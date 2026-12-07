BEGIN;

ALTER FUNCTION public.creator_business_metrics_with_viewers(timestamptz, timestamptz)
  RENAME TO creator_business_metrics_with_viewers_v125;
REVOKE ALL ON FUNCTION public.creator_business_metrics_with_viewers_v125(timestamptz, timestamptz)
  FROM PUBLIC, anon, authenticated;

CREATE FUNCTION public.creator_business_metrics_with_viewers(
  p_start timestamptz, p_end timestamptz
) RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  trainer uuid := auth.uid();
  report jsonb;
  observed_until timestamptz := least(p_end, now());
  memberships jsonb;
BEGIN
  -- Preserve the existing owner authorization and report period checks.
  report := public.creator_business_metrics_with_viewers_v125(p_start, p_end);

  WITH paid_periods AS (
    SELECT receipt.order_id, receipt.user_id, receipt.period_start, receipt.period_end,
      min(receipt.paid_at) AS paid_at
    FROM public.creator_receipts AS receipt
    WHERE receipt.trainer_id = trainer AND receipt.user_id <> trainer
      AND receipt.fulfillable AND NOT receipt.refund_pending AND receipt.refunded_cents = 0
      AND receipt.paid_at < observed_until
      AND NOT EXISTS (
        SELECT 1 FROM public.creator_disputes AS dispute
        WHERE dispute.order_id = receipt.id AND dispute.status IN ('open', 'lost')
      )
    GROUP BY receipt.order_id, receipt.user_id, receipt.period_start, receipt.period_end
  ), renewals AS (
    SELECT count(*) AS renewal_count, count(DISTINCT period.user_id) AS renewed_members
    FROM paid_periods AS period
    WHERE period.paid_at >= p_start
      AND EXISTS (
        SELECT 1 FROM paid_periods AS previous
        WHERE previous.order_id = period.order_id
          AND previous.user_id = period.user_id
          AND previous.period_end = period.period_start
          AND previous.paid_at <= period.paid_at
      )
  ), start_members AS (
    SELECT DISTINCT user_id FROM paid_periods
    WHERE p_start < observed_until
      AND paid_at <= p_start AND period_start <= p_start AND period_end > p_start
  ), remaining_members AS (
    SELECT DISTINCT user_id FROM paid_periods
    WHERE period_start < observed_until AND period_end >= observed_until
  ), cohort AS (
    SELECT count(*) AS starting_members,
      count(*) FILTER (WHERE remaining.user_id IS NULL) AS lost_members
    FROM start_members AS initial
    LEFT JOIN remaining_members AS remaining ON remaining.user_id = initial.user_id
  )
  SELECT jsonb_build_object(
    'paidMembershipRenewals', CASE WHEN renewals.renewed_members >= 10
      THEN renewals.renewal_count / 10 * 10 END,
    'paidCoverageLossPercent', CASE WHEN cohort.starting_members >= 10 AND cohort.lost_members >= 10
      THEN cohort.lost_members * 10 / cohort.starting_members * 10 END
  ) INTO memberships
  FROM renewals CROSS JOIN cohort;

  RETURN report || memberships;
END;
$$;

REVOKE ALL ON FUNCTION public.creator_business_metrics_with_viewers(timestamptz, timestamptz)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.creator_business_metrics_with_viewers(timestamptz, timestamptz)
  TO authenticated;

COMMIT;
