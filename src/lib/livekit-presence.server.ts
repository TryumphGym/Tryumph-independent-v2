import { ParticipantInfo_State, type ParticipantInfo } from "livekit-server-sdk";

export function activeLiveKitParticipantIds(
  participants: ReadonlyArray<Pick<ParticipantInfo, "identity" | "state">>,
) {
  return participants.filter((participant) => participant.state === ParticipantInfo_State.ACTIVE)
    .map((participant) => participant.identity);
}
