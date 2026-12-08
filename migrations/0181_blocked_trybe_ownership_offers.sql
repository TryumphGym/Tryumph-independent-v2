BEGIN;

CREATE INDEX trybe_ownership_pending_pair
  ON public.trybe_ownership_offers(owner_id, recipient_id) WHERE status = 'pending';

CREATE FUNCTION public.guard_trybe_ownership_offer_block()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  IF TG_OP = 'INSERT' THEN
    PERFORM pg_advisory_xact_lock(hashtextextended(
      'trybe-ownership-pair:' || least(NEW.owner_id, NEW.recipient_id)::text || ':' ||
      greatest(NEW.owner_id, NEW.recipient_id)::text, 0));
  ELSIF NEW.status <> 'accepted' OR OLD.status = NEW.status THEN
    RETURN NEW;
  END IF;

  IF EXISTS (SELECT 1 FROM public.message_controls c WHERE c.blocked AND (
    (c.user_id = NEW.owner_id AND c.other_id = NEW.recipient_id) OR
    (c.user_id = NEW.recipient_id AND c.other_id = NEW.owner_id)
  )) THEN RAISE EXCEPTION 'Trybe ownership offer unavailable'; END IF;
  RETURN NEW;
END;
$$;

CREATE TRIGGER trybe_ownership_offer_block_guard
  BEFORE INSERT OR UPDATE OF status ON public.trybe_ownership_offers
  FOR EACH ROW EXECUTE FUNCTION public.guard_trybe_ownership_offer_block();

CREATE FUNCTION public.withdraw_blocked_trybe_ownership_offers()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  PERFORM pg_advisory_xact_lock(hashtextextended(
    'trybe-ownership-pair:' || least(NEW.user_id, NEW.other_id)::text || ':' ||
    greatest(NEW.user_id, NEW.other_id)::text, 0));
  UPDATE public.trybe_ownership_offers SET status = 'withdrawn', decided_at = now()
    WHERE status = 'pending' AND (
      (owner_id = NEW.user_id AND recipient_id = NEW.other_id) OR
      (owner_id = NEW.other_id AND recipient_id = NEW.user_id)
    );
  RETURN NEW;
END;
$$;

CREATE TRIGGER withdraw_trybe_ownership_offers_on_block
  AFTER INSERT OR UPDATE OF blocked ON public.message_controls FOR EACH ROW
  WHEN (NEW.blocked) EXECUTE FUNCTION public.withdraw_blocked_trybe_ownership_offers();

UPDATE public.trybe_ownership_offers o SET status = 'withdrawn', decided_at = now()
WHERE status = 'pending' AND EXISTS (
  SELECT 1 FROM public.message_controls c WHERE c.blocked AND (
    (c.user_id = o.owner_id AND c.other_id = o.recipient_id) OR
    (c.user_id = o.recipient_id AND c.other_id = o.owner_id)
  )
);

REVOKE ALL ON FUNCTION public.guard_trybe_ownership_offer_block(),
  public.withdraw_blocked_trybe_ownership_offers() FROM PUBLIC, anon, authenticated, service_role;

COMMIT;
