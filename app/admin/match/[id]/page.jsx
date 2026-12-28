"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import { useParams, useSearchParams } from "next/navigation";
import Link from "next/link";
import { matchReturnPath } from "@/lib/admin-match-navigation.mjs";
import { useAuth } from "@/components/AuthProvider";
import { supabase } from "@/lib/supabase";
import { readAdminMatch } from "@/lib/matchCache";
import { Crest } from "@/components/ui";
import { contrastInk } from "@/lib/design-system.mjs";
import LiveShootoutPanel from "@/components/admin/LiveShootoutPanel";
import { directPenaltyKnockout, matchAwaitingPenalties, shootoutSummary } from "@/lib/shootout-phase.mjs";
import MatchDecisionPanel from "@/components/admin/MatchDecisionPanel";
import JoinMatchInProgress, { ResyncMatchClock } from "@/components/admin/JoinMatchInProgress";
import EventTimeCorrection from "@/components/admin/EventTimeCorrection";
import { EVENT_TIME_TYPES } from "@/lib/event-time-correction.mjs";
import AdminColourPicker from "@/components/admin/AdminColourPicker";
import { activeAdminWorkspaceSection, adminWorkspaceSections } from "@/lib/admin-workspace.mjs";
import { DEFAULT_FORMATION, FORMATION_OPTIONS, getFormationSlots } from "@/lib/formations";
import { groupPlayersByPosition } from "@/lib/playerPositions";
import LineupShirtNumbers from "@/components/admin/LineupShirtNumbers";
import LineupPlayerActions from "@/components/admin/LineupPlayerActions";
import CaptainBadge from "@/components/CaptainBadge";
import { currentMatchLineup, lineupEventOrder, lineupNumberError, lineupTapAction, eligibleCaptainId, replaceDraftStarter } from "@/lib/match-lineup-management.mjs";
import {
  announcedStoppageMinutes,
  attributeMatchGoal,
  attributeMatchEventPlayer,
  correctMatchCard,
  correctMatchEventTime,
  enableMatchEventPlayers,
  deleteMatchEvent,
  EMPTY_MATCH_STATS,
  formatMatchClock,
  getEvents,
  getMatchRaw,
  getMatchLineups,
  getMatchPositionSwaps,
  setLiveMatchCaptain,
  swapMatchPlayers,
  recordLineupSubstitution,
  getMatchStats,
  listPlayers,
  listTeams,
  manageMatch,
  recordMatchEvent,
  reopenMatch,
  saveMatchStats,
  saveMatchLineup,
  setMatchStoppageTime,
  enableRetrospectiveRecording,
  startMatchWithKits,
  joinMatchInProgress,
  resyncLiveMatchClock,
  startRetrospectiveMatch,
  transitionMatchStatus,
  transitionRetrospectiveMatch,
  updateMatchPreviewDetails,
} from "@/lib/db";

const HEX_COLOR = /^#[0-9A-F]{6}$/i;
const GOAL_TYPES = [
  { value: "normal_goal", label: "Normal Goal" },
  { value: "penalty", label: "Penalty Goal" },
  { value: "free_kick", label: "Direct Free-Kick Goal" },
  { value: "own_goal", label: "Own Goal" },
];

const YELLOW_CARD_REASONS = [
  { value: "none", label: "No reason recorded" },
  { value: "foul", label: "Foul" },
  { value: "reckless_challenge", label: "Reckless challenge" },
  { value: "dissent", label: "Dissent" },
  { value: "time_wasting", label: "Time-wasting" },
  { value: "simulation", label: "Simulation" },
  { value: "persistent_fouling", label: "Persistent fouling" },
  { value: "handball", label: "Handball" },
  { value: "stopping_promising_attack", label: "Stopping a promising attack" },
  { value: "delaying_restart", label: "Delaying the restart" },
  { value: "excessive_celebration", label: "Excessive celebration" },
];

const RED_CARD_REASONS = [
  { value: "none", label: "No reason recorded" },
  { value: "violent_conduct", label: "Violent conduct" },
  { value: "serious_foul_play", label: "Serious foul play" },
  { value: "denial_obvious_goal_scoring_opportunity", label: "Denial of an obvious goal-scoring opportunity" },
  { value: "spitting_or_biting", label: "Spitting or biting" },
  { value: "offensive_insulting_abusive_language", label: "Offensive, insulting or abusive language or action" },
];

const CARD_REASON_LABELS = Object.fromEntries(
  [...YELLOW_CARD_REASONS, ...RED_CARD_REASONS].map((reason) => [reason.value, reason.label]),
);

function goalTypeLabel(value) {
  const normalized = value === "direct_goal" ? "normal_goal" : value;
  return GOAL_TYPES.find((item) => item.value === normalized)?.label || "Normal Goal";
}

function normalizeKitColor(color, fallback) {
  const next = String(color || "").trim().toUpperCase();
  return HEX_COLOR.test(next) ? next : fallback;
}

function kitColorDistance(first, second) {
  const left = normalizeKitColor(first, "#000000").slice(1);
  const right = normalizeKitColor(second, "#000000").slice(1);
  const red = parseInt(left.slice(0, 2), 16) - parseInt(right.slice(0, 2), 16);
  const green = parseInt(left.slice(2, 4), 16) - parseInt(right.slice(2, 4), 16);
  const blue = parseInt(left.slice(4, 6), 16) - parseInt(right.slice(4, 6), 16);
  return Math.sqrt(red * red + green * green + blue * blue);
}

function kitsAreDistinct(homeColor, awayColor) {
  return HEX_COLOR.test(homeColor) && HEX_COLOR.test(awayColor) && kitColorDistance(homeColor, awayColor) >= 80;
}

function suggestedAwayKit(homeColor, preferredColor) {
  const choices = [preferredColor, "#FFFFFF", "#111111", "#F5C518", "#E53935", "#2563EB"];
  return choices.map((color) => normalizeKitColor(color, "#FFFFFF")).find((color) => kitsAreDistinct(homeColor, color)) || "#FFFFFF";
}

function withDeadline(promise, milliseconds = 6000) {
  let timeoutId;
  const timeout = new Promise((_, reject) => {
    timeoutId = window.setTimeout(() => reject(new Error("The match request timed out.")), milliseconds);
  });
  return Promise.race([promise, timeout]).finally(() => window.clearTimeout(timeoutId));
}

export default function Scorer() {
  const { id } = useParams();
  const origin = useSearchParams().get("returnTo");
  const { role } = useAuth();
  const [m, setM] = useState(null);
  const [selectedSection, setSelectedSection] = useState(null);
  const [joinDraftFor, setJoinDraftFor] = useState(null);
  const [lineupSide, setLineupSide] = useState("home");
  const [events, setEvents] = useState([]);
  const [teams, setTeams] = useState({});
  const [squads, setSquads] = useState({});
  const [busy, setBusy] = useState(false);
  const [subFor, setSubFor] = useState(null);
  const [pending, setPending] = useState(null);
  const [error, setError] = useState("");
  const [now, setNow] = useState(0);
  const [stats, setStats] = useState({ ...EMPTY_MATCH_STATS });
  const [statsMessage, setStatsMessage] = useState("");
  const [lineups, setLineups] = useState({});
  const [savedLineups, setSavedLineups] = useState({});
  const [positionSwaps, setPositionSwaps] = useState([]);
  const [positionSwapsReady, setPositionSwapsReady] = useState(false);
  const [lineupBusy, setLineupBusy] = useState(null);
  const [lineupMessages, setLineupMessages] = useState({});
  const [homeKitColor, setHomeKitColor] = useState("");
  const [awayKitColor, setAwayKitColor] = useState("");
  const [previewDetails, setPreviewDetails] = useState({ round: "", venueName: "", venueLocation: "", venueCapacity: "", venueSurface: "Grass", weather: "", refereeName: "" });
  const [previewDetailsBusy, setPreviewDetailsBusy] = useState(false);
  const [previewDetailsMessage, setPreviewDetailsMessage] = useState("");
  const [notificationBusy, setNotificationBusy] = useState(false);
  const [notificationMessage, setNotificationMessage] = useState("");
  const kitInitializedFor = useRef(null);
  const previewDetailsInitializedFor = useRef(null);

  const loadLineups = useCallback(async () => {
    try {
      const savedLineups = await getMatchLineups(id);
      const editable = {};
      Object.entries(savedLineups).forEach(([teamId, lineup]) => {
        const starters = Array(11).fill(null);
        lineup.starters.forEach((player, fallbackIndex) => {
          const slotIndex = Number.isInteger(player.slotIndex) ? player.slotIndex : fallbackIndex;
          if (slotIndex >= 0 && slotIndex < 11) starters[slotIndex] = player.id;
        });
        editable[teamId] = {
          formation: lineup.formation || DEFAULT_FORMATION,
          starters,
          substitutes: lineup.substitutes.map((player) => player.id),
          captainId: lineup.captainId || null,
          currentCaptainId: lineup.currentCaptainId || null,
          numbers: Object.fromEntries([...lineup.starters, ...lineup.substitutes].map((player) => [player.id, String(player.number ?? "")])),
        };
      });
      setSavedLineups(editable);
      setLineups(editable);
    } catch (lineupError) {
      setLineupMessages((current) => ({ ...current, general: lineupError.message || "Could not load the match lineups." }));
    }
  }, [id]);

  const loadPositionSwaps = useCallback(async () => {
    try {
      setPositionSwaps(await getMatchPositionSwaps(id));
      setPositionSwapsReady(true);
    } catch (failure) {
      setPositionSwapsReady(false);
      setLineupMessages((current) => ({ ...current, general: failure.message || "Could not load live positions." }));
    }
  }, [id]);

  const load = useCallback(async () => {
    try {
      const mm = await withDeadline(getMatchRaw(id));
      if (!mm) throw new Error("This match was not found.");
      setM(mm);
      if (previewDetailsInitializedFor.current !== mm.id) {
        setPreviewDetails({
          round: mm.match_round || "",
          ...(mm.competition?.competition_type === "tournament" ? {
            homePenalties: String(mm.home_penalties ?? ""),
            awayPenalties: String(mm.away_penalties ?? ""),
          } : {}),
          venueName: mm.venue_name || "",
          venueLocation: mm.venue_location || "",
          venueCapacity: mm.venue_capacity == null ? "" : String(mm.venue_capacity),
          venueSurface: mm.venue_surface || "Grass",
          weather: mm.weather || "",
          refereeName: mm.referee_name || "",
        });
        previewDetailsInitializedFor.current = mm.id;
      }
      setError("");

      const [eventsOutcome, teamsOutcome, statsOutcome] = await Promise.allSettled([
        getEvents(id),
        listTeams(mm.organization_id),
        getMatchStats(id),
      ]);
      if (eventsOutcome.status === "fulfilled") setEvents(eventsOutcome.value);
      if (statsOutcome.status === "fulfilled") setStats(statsOutcome.value);
      if (teamsOutcome.status === "fulfilled") {
        const map = {};
        teamsOutcome.value.forEach((team) => { map[team.id] = team; });
        setTeams(map);
      }

      const [homePlayersOutcome, awayPlayersOutcome] = await Promise.allSettled([
        listPlayers(mm.home_id),
        listPlayers(mm.away_id),
      ]);
      setSquads({
        [mm.home_id]: homePlayersOutcome.status === "fulfilled" ? homePlayersOutcome.value : [],
        [mm.away_id]: awayPlayersOutcome.status === "fulfilled" ? awayPlayersOutcome.value : [],
      });
    } catch (loadError) {
      setError(loadError.message || "Could not load this match.");
    }
  }, [id]);

  useEffect(() => {
    const cached = readAdminMatch(id);
    if (cached) {
      setM(cached);
      const cachedTeams = {};
      if (cached.home_id && cached.home) cachedTeams[cached.home_id] = cached.home;
      if (cached.away_id && cached.away) cachedTeams[cached.away_id] = cached.away;
      setTeams(cachedTeams);
    }
    load();
    loadLineups();
    loadPositionSwaps();
    const firstTick = window.setTimeout(() => setNow(Date.now()), 0);
    const ticker = window.setInterval(() => setNow(Date.now()), 1000);
    let channel;
    if (supabase) {
      channel = supabase.channel(`scorer-${id}`)
        .on("postgres_changes", { event: "*", schema: "public", table: "events", filter: `match_id=eq.${id}` }, load)
        .on("postgres_changes", { event: "*", schema: "public", table: "matches", filter: `id=eq.${id}` }, load)
        .on("postgres_changes", { event: "*", schema: "public", table: "match_statistics", filter: `match_id=eq.${id}` }, load)
        .on("postgres_changes", { event: "*", schema: "public", table: "match_lineups", filter: `match_id=eq.${id}` }, loadLineups)
        .on("postgres_changes", { event: "*", schema: "public", table: "match_tactical_swaps", filter: `match_id=eq.${id}` }, loadPositionSwaps)
        .subscribe();
    }
    return () => {
      window.clearInterval(ticker);
      window.clearTimeout(firstTick);
      if (channel) supabase.removeChannel(channel);
    };
  }, [id, load, loadLineups, loadPositionSwaps]);

  useEffect(() => {
    if (!m) return;
    const homeTeam = teams[m.home_id];
    const awayTeam = teams[m.away_id];
    if (!homeTeam || !awayTeam) return;
    const nextHome = normalizeKitColor(m.home_kit_color || homeTeam.color, "#18A558");
    const preferredAway = normalizeKitColor(m.away_kit_color || awayTeam.color, "#2563EB");
    if (m.status !== "scheduled") {
      setHomeKitColor(nextHome);
      setAwayKitColor(suggestedAwayKit(nextHome, preferredAway));
      kitInitializedFor.current = m.id;
      return;
    }
    if (kitInitializedFor.current === m.id) return;
    setHomeKitColor(nextHome);
    setAwayKitColor(suggestedAwayKit(nextHome, preferredAway));
    kitInitializedFor.current = m.id;
  }, [m, teams]);

  const backPath = matchReturnPath(m, origin);
  if (!m) return <AdminMatchShell error={error} onRetry={load} backPath={backPath} />;
  const homeTeam = teams[m.home_id] || { name: "Home", color: "#18A558" };
  const awayTeam = teams[m.away_id] || { name: "Away", color: "#2563EB" };
  const home = { ...homeTeam, color: homeKitColor || m.home_kit_color || homeTeam.color };
  const away = { ...awayTeam, color: awayKitColor || m.away_kit_color || awayTeam.color };
  const storedHome = m.home_score ?? events.filter((e) => e.type === "goal" && e.side === "home").length;
  const storedAway = m.away_score ?? events.filter((e) => e.type === "goal" && e.side === "away").length;
  const displayedHome = storedHome;
  const displayedAway = storedAway;
  const sideTeamId = (side) => (side === "home" ? m.home_id : m.away_id);
  const fullTimeLocked = m.status === "ft" && Boolean(m.locked_at);
  const managementLocked = fullTimeLocked || ["awarded", "cancelled", "postponed"].includes(m.status);
  const isRetrospective = m.operation_mode === "retrospective";
  const canRecord = ["live", "et_live"].includes(m.status) || (m.status === "ft" && !m.locked_at);
  const canChangeLiveLineup = !isRetrospective && !managementLocked && ["live", "ht", "et_live", "et_ht"].includes(m.status);
  const canCorrectSubstitution = m.status === "ft" && !m.locked_at && Boolean(m.reopened_at) && !matchAwaitingPenalties(m);
  const canSubstitute = canChangeLiveLineup || (isRetrospective && canRecord && !managementLocked) || canCorrectSubstitution;
  const canCorrect = ["live", "ht", "et_live", "et_ht"].includes(m.status) || (m.status === "ft" && !m.locked_at);
  const canAttributeGoal = m.status === "ft" ? role === "admin" : canCorrect;
  const canCorrectCard = m.status === "ft" ? role === "admin" : canCorrect;
  const canCorrectEventTime = m.status === "ft" ? role === "admin" : canCorrect;
  const hasPublishedLineup = (teamId) => Boolean(savedLineups[teamId]?.starters?.some(Boolean) || savedLineups[teamId]?.substitutes?.length);
  const quickTeam = (teamId) => Boolean(m.competition?.allow_event_players && !hasPublishedLineup(teamId));
  const canEnableQuickPlayers = role === "admin" && m.competition_id && !m.competition?.allow_event_players && (!hasPublishedLineup(m.home_id) || !hasPublishedLineup(m.away_id));

  async function run(operation, closePending = false) {
    setBusy(true);
    setError("");
    try {
      const result = await operation();
      if (result?.error) throw result.error;
      if (closePending) setPending(null);
      await load();
      return true;
    } catch (operationError) {
      setError(operationError.message || "The action could not be completed.");
      return false;
    } finally {
      setBusy(false);
    }
  }

  async function submitMatchDecision(action, details) {
    return run(() => manageMatch(id, action, details));
  }

  function changePreviewDetail(key, value) {
    setPreviewDetails((current) => ({ ...current, [key]: value }));
    setPreviewDetailsMessage("");
  }

  async function savePreviewDetails(event) {
    event.preventDefault();
    setPreviewDetailsBusy(true);
    setPreviewDetailsMessage("");
    try {
      const details = { ...previewDetails };
      if (m.live_shootout) {
        delete details.homePenalties;
        delete details.awayPenalties;
      }
      const { homePenalties, awayPenalties } = details;
      if (homePenalties || awayPenalties) {
        const valid = [homePenalties, awayPenalties].every((score) => /^\d{1,2}$/.test(score || ""));
        if (!valid || Number(homePenalties) === Number(awayPenalties) || m.home_score !== m.away_score || !["ft", "awarded"].includes(m.status)) {
          throw new Error("Record two different shootout scores only after a tied match is complete.");
        }
      }
      const result = await updateMatchPreviewDetails(id, details);
      if (result.error) throw result.error;
      setM((current) => ({ ...current, ...result.data }));
      setPreviewDetailsMessage("Public match details saved.");
    } catch (previewError) {
      setPreviewDetailsMessage(previewError.message || "The public match details could not be saved.");
    } finally {
      setPreviewDetailsBusy(false);
    }
  }

  function beginEvent(type, side) {
    if ((type === "sub" ? !canSubstitute : !canRecord) || busy) return;
    setError("");
    if (isRetrospective) {
      setPending({ type: "event_time", eventType: type, side });
      return;
    }
    if (type === "sub") { setSubFor({ side }); return; }
    setPending({ type, side });
  }

  function continueTimedEvent(timing) {
    if (pending?.type !== "event_time") return;
    const { eventType, side } = pending;
    if (eventType === "goal") {
      setPending(null);
      void recordGoal(side, timing);
      return;
    }
    if (eventType === "sub") {
      setPending(null);
      setSubFor({ side, timing });
      return;
    }
    setPending({ type: eventType, side, timing });
  }

  async function commitPending(selection) {
    if (!pending) return;
    const player = selection?.player || null;
    const assist = selection?.assist || null;
    const event = {
      type: pending.type,
      side: pending.side,
      player_id: player?.id || null,
      player: player?.name || null,
      assist: assist?.name || null,
      goal_type: null,
      card_type: selection?.cardType || null,
      card_reason: selection?.cardReason || null,
      recipient_type: selection?.recipientType || null,
      timing: pending.timing || null,
      quickName: selection?.quickName || null,
      quickNumber: selection?.quickNumber ?? null,
    };
    let createdEvent = null;
    const saved = await run(async () => {
      const response = await recordMatchEvent(id, event);
      createdEvent = response?.data || null;
      return response;
    }, true);
    if (saved && createdEvent?.id && ["red", "miss"].includes(createdEvent.type) && !isRetrospective) {
      await notifyFollowers({ kind: "event", eventId: createdEvent.id });
    }
  }

  async function recordGoal(side, timing = null) {
    if (!canRecord || busy) return;
    if (isRetrospective && !timing) {
      setError("");
      setPending({ type: "event_time", eventType: "goal", side });
      return;
    }
    setError("");
    let createdEvent = null;
    const saved = await run(async () => {
      const response = await recordMatchEvent(id, {
        type: "goal",
        side,
        player_id: null,
        player: null,
        assist: null,
        goal_type: "normal_goal",
        timing,
      });
      createdEvent = response?.data || null;
      return response;
    });
    if (!saved || !createdEvent?.id) return;
    setPending({
      type: "goal_attribution",
      side,
      event: createdEvent,
      recordedAt: createdEvent.created_at || new Date().toISOString(),
    });
    if (!isRetrospective) void notifyFollowers({ kind: "event", eventId: createdEvent.id });
  }

  function openGoalAttribution(event) {
    if (!canAttributeGoal || busy) return;
    setError("");
    setPending({
      type: "goal_attribution",
      side: event.side,
      event,
      recordedAt: event.created_at || new Date().toISOString(),
    });
  }

  async function confirmGoalAttribution(selection) {
    const goalEvent = pending?.event;
    if (!goalEvent?.id) return;
    let updatedEvent = null;
    const saved = await run(async () => {
      const response = await attributeMatchGoal(goalEvent.id, {
        player_id: selection?.player?.id || null,
        assist_id: selection?.assist?.id || null,
        goal_type: selection?.goalType || "normal_goal",
        player_name: selection?.quickName || null,
        player_number: selection?.quickNumber ?? null,
        assist_name: selection?.quickAssist || null,
      });
      updatedEvent = response?.data || null;
      return response;
    }, true);
    if (saved && updatedEvent?.id && updatedEvent.player && !goalEvent.player && !isRetrospective && !goalEvent.historical_entry && ["live", "et_live", "ht", "et_ht"].includes(m.status)) {
      void notifyFollowers({ kind: "scorer", eventId: updatedEvent.id });
    }
  }

  function openEventPlayerAttribution(event) {
    if (!canAttributeGoal || busy || event.type !== "miss") return;
    setError("");
    setPending({ type: "event_player_attribution", side: event.side, event });
  }

  async function confirmEventPlayerAttribution(selection) {
    if (!pending?.event?.id) return;
    await run(() => attributeMatchEventPlayer(pending.event.id, {
      player_id: selection.playerId || null,
      player_name: selection.name || null,
      player_number: selection.number ?? null,
    }), true);
  }

  function openCardCorrection(event) {
    if (!canCorrectCard || busy || !["yellow", "red"].includes(event.type)) return;
    setError("");
    setPending({ type: "card_correction", event });
  }

  async function confirmCardCorrection(details) {
    if (!canCorrectCard || busy || pending?.type !== "card_correction") return;
    await run(() => correctMatchCard(pending.event.id, "revise", details), true);
  }

  function openEventTimeCorrection(event) {
    if (!canCorrectEventTime || busy || !EVENT_TIME_TYPES.includes(event.type)) return;
    setError("");
    setPending({ type: "event_time_correction", event });
  }

  async function confirmEventTimeCorrection(timing) {
    if (!canCorrectEventTime || busy || pending?.type !== "event_time_correction") return;
    await run(() => correctMatchEventTime(pending.event, timing), true);
  }

  async function reverseCard(event) {
    if (!canCorrectCard || busy || !["yellow", "red"].includes(event.type)) return;
    const name = event.player || (event.recipient_type === "team_official" ? "team official" : "unidentified player");
    if (!window.confirm(`Reverse the ${event.type} card for ${name}? The card will be removed from the match record and its automatic statistics.`)) return;
    await run(() => correctMatchCard(event.id, "reverse"));
  }

  async function enableQuickPlayersHere() {
    if (!canEnableQuickPlayers || busy) return;
    if (!window.confirm("Enable quick player registration for this entire competition? Teams with published lineups will still use their registered players.")) return;
    await run(() => enableMatchEventPlayers(id));
  }

  async function undoLast(type, side) {
    const latest = events
      .filter((event) => event.type === type && event.side === side)
      .sort((a, b) => new Date(b.created_at) - new Date(a.created_at))[0];
    if (latest) await run(() => deleteMatchEvent(latest.id));
  }

  async function changeStatus(status) {
    const previousStatus = m.status;
    if (status === "et_live" && !["et_live", "et_ht"].includes(previousStatus) && m.competition?.competition_type === "tournament") {
      setError("Tournament matches do not start extra time. Tied knockout games proceed to penalties.");
      return;
    }
    if (m.status === "scheduled" && status === "live") {
      await startScheduledMatch("live");
      return;
    }
    const saved = await run(() => isRetrospective
      ? transitionRetrospectiveMatch(id, status)
      : transitionMatchStatus(id, status));
    if (saved && !isRetrospective) await notifyFollowers({ kind: "status", previousStatus });
  }

  async function startScheduledMatch(mode) {
    if (busy || m.status !== "scheduled") return;
    if (!kitsAreDistinct(homeKitColor, awayKitColor)) {
      setSelectedSection("setup");
      setError("The home and away kits clash. Choose a clearly different away kit before kick-off.");
      return;
    }
    const retrospective = mode === "retrospective";
    const saved = await run(() => retrospective
      ? startRetrospectiveMatch(id, homeKitColor, awayKitColor)
      : startMatchWithKits(id, homeKitColor, awayKitColor));
    if (saved) setSelectedSection("live");
    if (saved && !retrospective) await notifyFollowers({ kind: "status", previousStatus: "scheduled" });
  }

  async function publishJoinDraft(draft) {
    if (busy || m.status !== "scheduled") return false;
    if (!kitsAreDistinct(homeKitColor, awayKitColor)) {
      setSelectedSection("setup");
      setError("Confirm distinct home and away kits before joining. Your earlier events are still in the Live scoring tab.");
      return false;
    }
    const saved = await run(() => joinMatchInProgress(id, homeKitColor, awayKitColor, draft));
    if (saved) {
      setJoinDraftFor(null);
      setSelectedSection("live");
      // Historical events are deliberately silent. Future live events use normal alerts.
      void notifyFollowers({ kind: "status", previousStatus: "joined" });
    }
    return saved;
  }

  async function switchToRetrospective() {
    if (busy || isRetrospective) return;
    await run(() => enableRetrospectiveRecording(id));
  }

  async function notifyFollowers(payload) {
    try {
      const { data } = await supabase.auth.getSession();
      const token = data.session?.access_token;
      if (!token) throw new Error("The administrator session could not be verified.");
      const response = await fetch("/api/push/notify", {
        method: "POST",
        keepalive: true,
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ matchId: id, ...payload }),
      });
      const result = await response.json().catch(() => ({}));
      if (!response.ok) {
        throw new Error(result.error || "Please try again.");
      }
      return result;
    } catch (notificationError) {
      setError(`The match update was saved, but notifications were not delivered. ${notificationError.message || "Please try again."}`);
      return null;
    }
  }

  async function testNotifications() {
    if (notificationBusy) return;
    setNotificationBusy(true);
    setNotificationMessage("");
    setError("");
    try {
      const result = await notifyFollowers({ kind: "test" });
      if (result) {
        const deviceLabel = result.sent === 1 ? "device" : "devices";
        setNotificationMessage(`Test notification sent to ${result.sent} ${deviceLabel}.`);
      }
    } finally {
      setNotificationBusy(false);
    }
  }

  async function deliberatelyReopen() {
    const reason = window.prompt("Why are you reopening this full-time match? This is stored in the audit log.");
    if (reason === null) return;
    await run(() => reopenMatch(id, reason));
  }

  async function setStoppageTime(minutes) {
    await run(() => setMatchStoppageTime(id, minutes));
  }

  async function removeEvent(eventId) {
    await run(() => deleteMatchEvent(eventId));
  }

  async function saveSub(side, incomingPlayer, outgoingPlayer) {
    if (!canSubstitute || busy) return;
    const saved = await run(() => recordLineupSubstitution(
      id, side, incomingPlayer.id, outgoingPlayer.id, typeof subFor === "object" ? subFor.timing : null
    ));
    if (saved) setSubFor(null);
  }

  async function saveLivePositionSwap(side, first, second) {
    if (!canChangeLiveLineup || busy || !positionSwapsReady) return;
    const teamId = sideTeamId(side);
    await run(async () => {
      const result = await swapMatchPlayers(id, teamId, first, second);
      if (!result.error) await loadPositionSwaps();
      return result;
    });
  }

  async function saveLiveCaptain(side, playerId) {
    if (!canChangeLiveLineup || busy || !positionSwapsReady) return false;
    if (!matchLineupState(side).slots.includes(playerId)) return false;
    return run(async () => {
      const result = await setLiveMatchCaptain(id, sideTeamId(side), playerId);
      if (!result.error) await loadLineups();
      return result;
    });
  }

  function changeStat(key, value) {
    const parsed = Number(value);
    const nextValue = Number.isFinite(parsed) ? Math.max(0, parsed) : 0;
    setStats((current) => {
      if (key === "home_possession" || key === "away_possession") {
        const possession = Math.min(100, Math.round(nextValue));
        const oppositeKey = key === "home_possession" ? "away_possession" : "home_possession";
        return { ...current, [key]: possession, [oppositeKey]: 100 - possession };
      }
      return { ...current, [key]: nextValue };
    });
    setStatsMessage("");
  }

  async function saveStatistics() {
    if (Number(stats.home_possession) + Number(stats.away_possession) !== 100) {
      setStatsMessage("Possession must total 100%.");
      return;
    }
    const saved = await run(() => saveMatchStats(id, stats));
    setStatsMessage(saved ? "Stats saved." : "Stats were not saved.");
  }

  function currentLineup(teamId) {
    return lineups[teamId] || { formation: DEFAULT_FORMATION, starters: Array(11).fill(null), substitutes: [], numbers: {} };
  }

  function changeFormation(teamId, formation) {
    setLineups((current) => {
      const lineup = current[teamId] || { formation: DEFAULT_FORMATION, starters: Array(11).fill(null), substitutes: [], numbers: {} };
      return { ...current, [teamId]: { ...lineup, formation } };
    });
    setLineupMessages((current) => ({ ...current, [teamId]: "" }));
  }

  function assignStarter(teamId, slotIndex, playerId) {
    const lineup = currentLineup(teamId);
    const starters = [...lineup.starters];
    const selectedPlayerId = playerId || null;
    starters.forEach((assignedPlayerId, index) => {
      if (selectedPlayerId && assignedPlayerId === selectedPlayerId) starters[index] = null;
    });
    starters[slotIndex] = selectedPlayerId;
    setLineups((current) => ({
      ...current,
      [teamId]: {
        ...lineup,
        starters,
        substitutes: lineup.substitutes.filter((idValue) => idValue !== selectedPlayerId),
        captainId: eligibleCaptainId(starters, lineup.captainId),
      },
    }));
    setLineupMessages((current) => ({ ...current, [teamId]: "" }));
  }

  function toggleSubstitute(teamId, playerId) {
    const lineup = currentLineup(teamId);
    const isSubstitute = lineup.substitutes.includes(playerId);
    const substitutes = isSubstitute
      ? lineup.substitutes.filter((idValue) => idValue !== playerId)
      : [...lineup.substitutes, playerId];
    const starters = lineup.starters.map((idValue) => idValue === playerId ? null : idValue);
    setLineups((current) => ({
      ...current,
      [teamId]: { ...lineup, starters, substitutes, captainId: eligibleCaptainId(starters, lineup.captainId) },
    }));
    setLineupMessages((current) => ({ ...current, [teamId]: "" }));
  }

  function selectDraftCaptain(teamId, playerId) {
    setLineups((current) => {
      const lineup = current[teamId] || currentLineup(teamId);
      return { ...current, [teamId]: { ...lineup, captainId: eligibleCaptainId(lineup.starters, playerId) } };
    });
    setLineupMessages((current) => ({ ...current, [teamId]: "" }));
  }

  function substituteDraftPlayer(teamId, outgoingId, incomingId) {
    setLineups((current) => {
      const lineup = current[teamId] || currentLineup(teamId);
      return { ...current, [teamId]: replaceDraftStarter(lineup, outgoingId, incomingId) };
    });
    setLineupMessages((current) => ({ ...current, [teamId]: "" }));
  }

  function changeShirtNumber(teamId, playerId, number) {
    setLineups((current) => {
      const lineup = current[teamId] || currentLineup(teamId);
      return { ...current, [teamId]: { ...lineup, numbers: { ...lineup.numbers, [playerId]: number } } };
    });
    setLineupMessages((current) => ({ ...current, [teamId]: "" }));
  }

  function swapStarterPositions(teamId, firstSlotIndex, secondSlotIndex) {
    if (firstSlotIndex === secondSlotIndex) return;
    const lineup = currentLineup(teamId);
    const starters = [...lineup.starters];
    [starters[firstSlotIndex], starters[secondSlotIndex]] = [starters[secondSlotIndex], starters[firstSlotIndex]];
    setLineups((current) => ({ ...current, [teamId]: { ...lineup, starters } }));
    setLineupMessages((current) => ({ ...current, [teamId]: "" }));
  }

  function resetTeamLineup(teamId) {
    const saved = savedLineups[teamId] || { formation: DEFAULT_FORMATION, starters: Array(11).fill(null), substitutes: [], numbers: {} };
    setLineups((current) => ({
      ...current,
      [teamId]: {
        formation: saved.formation || DEFAULT_FORMATION,
        starters: [...(saved.starters || Array(11).fill(null))],
        substitutes: [...(saved.substitutes || [])],
        numbers: { ...saved.numbers },
        captainId: saved.captainId || null,
      },
    }));
    setLineupMessages((current) => ({ ...current, [teamId]: "Draft reset to the last published lineup." }));
  }

  async function saveTeamLineup(teamId) {
    const validationError = lineupValidationError(squads[teamId] || [], currentLineup(teamId));
    if (validationError) {
      setLineupMessages((current) => ({ ...current, [teamId]: validationError }));
      return;
    }
    setLineupBusy(teamId);
    setLineupMessages((current) => ({ ...current, [teamId]: "" }));
    try {
      const result = await saveMatchLineup(id, teamId, currentLineup(teamId));
      if (result?.error) throw result.error;
      await loadLineups();
      setLineupMessages((current) => ({ ...current, [teamId]: "Lineup saved and published." }));
    } catch (lineupError) {
      setLineupMessages((current) => ({ ...current, [teamId]: lineupError.message || "The lineup could not be saved." }));
    } finally {
      setLineupBusy(null);
    }
  }

  function matchLineupState(side, beforeEvent = null) {
    const teamId = sideTeamId(side);
    const lineup = savedLineups[teamId];
    const squad = (squads[teamId] || []).map((player) => ({ ...player, number: lineup?.numbers?.[player.id] || null }));
    const swaps = positionSwaps.filter((swap) => swap.team_id === teamId);
    const current = currentMatchLineup(lineup, squad, events, side, swaps, beforeEvent);
    const byId = Object.fromEntries(squad.map((player) => [player.id, player]));
    return {
      ...current,
      captainId: eligibleCaptainId(current.slots, lineup?.currentCaptainId),
      squad,
      formation: lineup?.formation || DEFAULT_FORMATION,
      onFieldPlayers: current.slots.map((playerId) => byId[playerId]).filter(Boolean),
      availableSubstitutes: current.bench.map((playerId) => byId[playerId]).filter(Boolean),
    };
  }

  function substitutionPools(side, beforeEvent = null) {
    return matchLineupState(side, beforeEvent);
  }

  function openLiveLineup(side) {
    setLineupSide(side);
    openSection("lineups");
  }

  function goalAttributionPools(goalEvent) {
    const scoringSide = goalEvent.side;
    const opponentSide = scoringSide === "home" ? "away" : "home";
    return {
      scoring: quickTeam(sideTeamId(scoringSide)) ? squads[sideTeamId(scoringSide)] || [] : substitutionPools(scoringSide, goalEvent).onFieldPlayers,
      opponent: quickTeam(sideTeamId(opponentSide)) ? squads[sideTeamId(opponentSide)] || [] : substitutionPools(opponentSide, goalEvent).onFieldPlayers,
      quickScoring: quickTeam(sideTeamId(scoringSide)),
      quickOpponent: quickTeam(sideTeamId(opponentSide)),
    };
  }

  const tournament = m.competition?.competition_type === "tournament";
  const directPenalties = directPenaltyKnockout(m);
  const tiedKnockout = directPenalties && storedHome === storedAway && m.home_id && m.away_id;
  const awaitingShootout = matchAwaitingPenalties(m);
  const actions = statusActions(m.status, fullTimeLocked, isRetrospective, m.current_period)
    .filter(action => !(tournament && action.status === "et_live" && !["et_live", "et_ht"].includes(m.status)))
    .map(action => tiedKnockout && action.status === "ft" && m.status !== "ft"
      ? { ...action, label: "End playing time · Go to penalties" }
      : action);
  const pendingGoalPools = pending?.type === "goal_attribution" && pending.event
    ? goalAttributionPools(pending.event)
    : null;

  const section = activeAdminWorkspaceSection(selectedSection, m.status, role);
  const sections = adminWorkspaceSections(role);
  function openSection(next) {
    setSelectedSection(next);
    window.scrollTo(0, 0);
  }

  return (
    <div className="admin-match-workspace">
      <Link href={backPath} className="admin-workspace-back">← {backPath === "/admin/matches" ? "All matches" : "Back to competition matches"}</Link>
      <div className="admin-scoreboard admin-workspace-scoreboard">
        <div className="admin-score-team"><Badge t={home} size={32} /><span>{home.name}</span></div>
        <div className="admin-score-center">
          <strong>{displayedHome} - {displayedAway}</strong>
          <span className="admin-score-status" data-live={["live", "et_live"].includes(m.status) || awaitingShootout}>{clockStatus(m, now)}</span>
        </div>
        <div className="admin-score-team admin-score-away"><Badge t={away} size={32} /><span>{away.name}</span></div>
      </div>
      {pending?.type === "goal_attribution" && <p className="admin-workspace-message">Goal saved. Add the scorer while play continues.</p>}
      <nav className="admin-workspace-tabs" aria-label="Match workspace">
        {sections.map((item) => <button key={item.id} type="button" aria-pressed={section === item.id} aria-controls={`match-panel-${item.id}`} onClick={() => openSection(item.id)}>{item.label}</button>)}
      </nav>
      {error && <div role="alert" style={{ color: "var(--admin-danger)", background: "var(--admin-danger-bg)", border: "1px solid var(--admin-danger)", borderRadius: 10, padding: 10, fontSize: "var(--type-body)", marginBottom: 12 }}>{error}</div>}
      {["live", "events"].includes(section) && m.competition_id && (!hasPublishedLineup(m.home_id) || !hasPublishedLineup(m.away_id)) && (
        <div style={{ ...card, display: "flex", gap: 10, alignItems: "center", flexWrap: "wrap" }}>
          <div style={{ flex: "1 1 210px" }}><strong>Quick player registration: {m.competition?.allow_event_players ? "Enabled" : "Disabled"}</strong><div style={{ color: "var(--admin-muted, #8E939B)", fontSize: "var(--type-label)", marginTop: 4 }}>{m.competition?.allow_event_players ? "Type a player name for a team without a published lineup." : "Enable this for competitions without registered squads. Published lineups remain protected."}</div></div>
          {canEnableQuickPlayers && <button type="button" style={{ ...pill, background: "var(--admin-primary-bg)", color: "var(--admin-primary-fg)" }} disabled={busy} onClick={enableQuickPlayersHere}>Enable quick registration</button>}
        </div>
      )}

      <section id="match-panel-setup" aria-label="Match setup" hidden={section !== "setup"} className="admin-workspace-panel">
      {role === "admin" && (
        <form onSubmit={savePreviewDetails} style={card}>
          <div style={label}>Match details</div>
          <div style={{ color: "var(--admin-dim)", fontSize: "var(--type-label)", lineHeight: 1.5, marginBottom: 14 }}>
            These details appear in the public Preview tab before and during the match.
          </div>
          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(min(100%, 190px), 1fr))", gap: 10 }}>
            <PreviewField label="Round or stage"><input value={previewDetails.round} onChange={(event) => changePreviewDetail("round", event.target.value)} placeholder="Round 2" maxLength={80} style={finp} /></PreviewField>
            {!m.live_shootout && previewDetails.homePenalties !== undefined && [
              ["Home shootout score", "homePenalties"], ["Away shootout score", "awayPenalties"],
            ].map(([title, key]) => <PreviewField key={key} label={title}><input type="number" min="0" max="99" value={previewDetails[key]} onChange={(event) => changePreviewDetail(key, event.target.value)} placeholder="Leave blank if none" style={finp} /></PreviewField>)}
            <PreviewField label="Venue name"><input value={previewDetails.venueName} onChange={(event) => changePreviewDetail("venueName", event.target.value)} placeholder="Buya Community Park" maxLength={120} style={finp} /></PreviewField>
            <PreviewField label="Venue location"><input value={previewDetails.venueLocation} onChange={(event) => changePreviewDetail("venueLocation", event.target.value)} placeholder="Buya, Kpandai District" maxLength={160} style={finp} /></PreviewField>
            <PreviewField label="Venue capacity"><input type="number" min="0" value={previewDetails.venueCapacity} onChange={(event) => changePreviewDetail("venueCapacity", event.target.value)} placeholder="3000" style={finp} /></PreviewField>
            <PreviewField label="Playing surface"><input value={previewDetails.venueSurface} onChange={(event) => changePreviewDetail("venueSurface", event.target.value)} placeholder="Grass" maxLength={60} style={finp} /></PreviewField>
            <PreviewField label="Weather"><input value={previewDetails.weather} onChange={(event) => changePreviewDetail("weather", event.target.value)} placeholder="27°C · Clear" maxLength={100} style={finp} /></PreviewField>
            <PreviewField label="Referee"><input value={previewDetails.refereeName} onChange={(event) => changePreviewDetail("refereeName", event.target.value)} placeholder="Referee's full name" maxLength={120} style={finp} /></PreviewField>
          </div>
          <button type="submit" disabled={previewDetailsBusy} style={{ ...pill, marginTop: 12, background: "var(--admin-primary-bg)", color: "var(--admin-primary-fg)", opacity: previewDetailsBusy ? 0.5 : 1 }}>{previewDetailsBusy ? "Saving…" : "Save public details"}</button>
          {previewDetailsMessage && <div style={{ color: /saved/i.test(previewDetailsMessage) ? "var(--admin-accent)" : "var(--admin-warning)", fontSize: "var(--type-label)", marginTop: 10 }}>{previewDetailsMessage}</div>}
        </form>
      )}

      {m.status === "scheduled" && (
        <div style={card}>
          <div style={label}>Match kits</div>
          <div style={{ color: "var(--admin-dim)", fontSize: "var(--type-label)", lineHeight: 1.5, marginBottom: 14 }}>
            Confirm both match kits before kick-off. If the team colours clash, the away team must change kit.
          </div>
          <div className="admin-kit-grid">
            <KitPicker label="Home kit" team={homeTeam} color={homeKitColor} onChange={setHomeKitColor} />
            <KitPicker label="Away kit" team={awayTeam} color={awayKitColor} onChange={setAwayKitColor} />
          </div>
          {!kitsAreDistinct(homeKitColor, awayKitColor) && (
            <div role="alert" style={{ color: "var(--admin-danger)", background: "var(--admin-danger-bg)", border: "1px solid var(--admin-danger)", borderRadius: 9, padding: 10, fontSize: "var(--type-label)", marginTop: 12 }}>
              Kit clash detected. Select a different away kit to enable kick-off.
            </div>
          )}
        </div>
      )}
      <div style={{ ...card, display: "flex", alignItems: "center", justifyContent: "space-between", gap: 12, marginBottom: 12 }}>
        <div>
          <div style={{ color: "var(--admin-text)", fontSize: "var(--type-body)" }}>Match notifications</div>
          <div style={{ color: notificationMessage ? "var(--admin-accent)" : "var(--admin-dim)", fontSize: "var(--type-caption)", marginTop: 3 }}>
            {notificationMessage || "Send a test to every phone following this match."}
          </div>
        </div>
        <button
          type="button"
          onClick={testNotifications}
          disabled={notificationBusy}
          style={{ ...pill, flexShrink: 0, opacity: notificationBusy ? 0.55 : 1 }}
        >
          {notificationBusy ? "Testing..." : "Send test"}
        </button>
      </div>

      {m.status === "scheduled" && <button type="button" className="admin-primary-button" onClick={() => openSection("live")}>Continue to live scoring</button>}
      </section>
      <section id="match-panel-lineups" aria-label="Lineups" hidden={section !== "lineups"} className="admin-workspace-panel">
      <div style={card}>
        <div style={label}>Lineups</div>
        <div style={{ color: "var(--admin-dim)", fontSize: "var(--type-label)", lineHeight: 1.5, marginBottom: 14 }}>
          {m.status === "scheduled" ? "Select starters, substitutes and captain. Shirt numbers are optional. Tap a starter to choose an action. Saving publishes the lineup." : "Tap a player to make them captain, substitute or swap positions. You can still tap two players directly to make a change."}
        </div>
        {lineupMessages.general && <div role="alert" style={{ color: "var(--admin-danger)", fontSize: "var(--type-label)", marginBottom: 12 }}>{lineupMessages.general}</div>}
        <div className="admin-workspace-tabs admin-lineup-tabs" role="group" aria-label="Select team lineup">
          {[["home", home], ["away", away]].map(([side, team]) => <button type="button" key={side} aria-pressed={lineupSide === side} onClick={() => setLineupSide(side)}>{team.name}</button>)}
        </div>
        <div className="admin-lineup-editor">
          <div hidden={lineupSide !== "home"}>
          {m.status !== "scheduled" && hasPublishedLineup(m.home_id) ? (
            <LiveLineupEditor
              team={home}
              state={matchLineupState("home")}
              disabled={busy || !canChangeLiveLineup || !positionSwapsReady}
              onSwap={(first, second) => saveLivePositionSwap("home", first, second)}
              onCaptain={(playerId) => saveLiveCaptain("home", playerId)}
              onSubstitute={(incomingId, outgoingId) => { setError(""); setSubFor({ side: "home", incomingId, outgoingId }); }}
              onRetry={loadPositionSwaps}
              ready={positionSwapsReady}
            />
          ) : <LineupTeamEditor
            team={home}
            squad={squads[m.home_id] || []}
            lineup={currentLineup(m.home_id)}
            busy={lineupBusy === m.home_id}
            disabled={Boolean(lineupBusy) || managementLocked}
            message={lineupMessages[m.home_id]}
            onFormationChange={(formation) => changeFormation(m.home_id, formation)}
            onStarterChange={(slotIndex, playerId) => assignStarter(m.home_id, slotIndex, playerId)}
            onNumberChange={(playerId, number) => changeShirtNumber(m.home_id, playerId, number)}
            onCaptainChange={(playerId) => selectDraftCaptain(m.home_id, playerId)}
            onDraftSubstitute={(outgoingId, incomingId) => substituteDraftPlayer(m.home_id, outgoingId, incomingId)}
            onStarterSwap={(firstSlotIndex, secondSlotIndex) => swapStarterPositions(m.home_id, firstSlotIndex, secondSlotIndex)}
            onSubstituteChange={(playerId) => toggleSubstitute(m.home_id, playerId)}
            onReset={() => resetTeamLineup(m.home_id)}
            onSave={() => saveTeamLineup(m.home_id)}
          />}
          </div>
          <div hidden={lineupSide !== "away"}>
          {m.status !== "scheduled" && hasPublishedLineup(m.away_id) ? (
            <LiveLineupEditor
              team={away}
              state={matchLineupState("away")}
              disabled={busy || !canChangeLiveLineup || !positionSwapsReady}
              onSwap={(first, second) => saveLivePositionSwap("away", first, second)}
              onCaptain={(playerId) => saveLiveCaptain("away", playerId)}
              onSubstitute={(incomingId, outgoingId) => { setError(""); setSubFor({ side: "away", incomingId, outgoingId }); }}
              onRetry={loadPositionSwaps}
              ready={positionSwapsReady}
            />
          ) : <LineupTeamEditor
            team={away}
            squad={squads[m.away_id] || []}
            lineup={currentLineup(m.away_id)}
            busy={lineupBusy === m.away_id}
            disabled={Boolean(lineupBusy) || managementLocked}
            message={lineupMessages[m.away_id]}
            onFormationChange={(formation) => changeFormation(m.away_id, formation)}
            onStarterChange={(slotIndex, playerId) => assignStarter(m.away_id, slotIndex, playerId)}
            onNumberChange={(playerId, number) => changeShirtNumber(m.away_id, playerId, number)}
            onCaptainChange={(playerId) => selectDraftCaptain(m.away_id, playerId)}
            onDraftSubstitute={(outgoingId, incomingId) => substituteDraftPlayer(m.away_id, outgoingId, incomingId)}
            onStarterSwap={(firstSlotIndex, secondSlotIndex) => swapStarterPositions(m.away_id, firstSlotIndex, secondSlotIndex)}
            onSubstituteChange={(playerId) => toggleSubstitute(m.away_id, playerId)}
            onReset={() => resetTeamLineup(m.away_id)}
            onSave={() => saveTeamLineup(m.away_id)}
          />}
          </div>
        </div>
      </div>

      </section>
      <section id="match-panel-live" aria-label="Live scoring" hidden={section !== "live"} className="admin-workspace-panel">
      {m.status === "ft" && storedHome === storedAway && m.home_id && m.away_id
        && directPenaltyKnockout(m)
        && (m.live_shootout || (m.home_penalties == null && m.away_penalties == null)) && (
          <LiveShootoutPanel key={m.id} match={m} home={home.name} away={away.name}
            onSaved={(state, action) => {
              setM((current) => ({ ...current, live_shootout: state }));
              if (state?.complete) void load();
              if (!isRetrospective && ["start", "finish"].includes(action)) void notifyFollowers({ kind: "status", previousStatus: "penalties" });
            }} />
      )}

      {m.status === "scheduled" && joinDraftFor === id && <JoinMatchInProgress savedLineups={savedLineups} key={id} match={m} home={home} away={away} squads={squads} busy={busy} onCancel={() => setJoinDraftFor(null)} onPublish={publishJoinDraft} />}
      {m.status === "scheduled" && joinDraftFor !== id && (
        <div style={card}>
          <div style={label}>Start or record match</div>
          <div style={{ color: "var(--admin-dim)", fontSize: "var(--type-label)", lineHeight: 1.5, marginBottom: 12 }}>
            <button type="button" onClick={() => openSection("setup")} className="admin-workspace-text-button">Confirm match kits</button> before starting. Choose completed-match recording for a match already played.
          </div>
          <div className="admin-record-grid">
            <RecordingModeAction
              title="Start live match"
              note="The match clock runs automatically and follower alerts are sent."
              onClick={() => startScheduledMatch("live")}
              disabled={busy}
            />
            <RecordingModeAction
              title="Join match in progress"
              note="Record missed events privately, then go live from the actual match time."
              onClick={() => setJoinDraftFor(id)}
              disabled={busy}
            />
            <RecordingModeAction
              title="Record completed match"
              note="Manual event times. Finish the match in one short session without live alerts."
              onClick={() => startScheduledMatch("retrospective")}
              disabled={busy}
            />
          </div>
        </div>
      )}
      {isRetrospective && (
        <>
          <div style={{ ...card, borderColor: "var(--admin-accent)" }}>
            <div style={label}>Completed-match recording</div>
            <div style={{ color: "var(--admin-accent)", fontSize: "var(--type-body)", marginBottom: 4 }}>{clockStatus(m, now)}</div>
            <div style={{ color: "var(--admin-dim)", fontSize: "var(--type-label)", lineHeight: 1.5, marginBottom: 12 }}>
              Add only the events you know. Every event will ask for its actual match minute. You can finish immediately without waiting for the clock.
            </div>
            <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
              {actions.map((action) => (
                <button key={action.status} disabled={busy} onClick={() => changeStatus(action.status)}
                  style={{ ...pill, background: action.primary ? "var(--admin-primary-bg)" : "var(--admin-inset)", color: action.primary ? "var(--admin-primary-fg)" : "var(--admin-text)" }}>{action.label}</button>
              ))}
              {role === "admin" && fullTimeLocked && (
                <button disabled={busy} onClick={deliberatelyReopen} style={{ ...pill, background: "var(--admin-warning-bg)", color: "var(--admin-warning)" }}>Reopen for correction</button>
              )}
            </div>
            {fullTimeLocked && <div style={{ color: "var(--admin-dim)", fontSize: "var(--type-label)", marginTop: 10 }}>Playing-time record is locked. Reopen only for a correction.</div>}
          </div>

          {!fullTimeLocked && (
            <div className="admin-scoring-grid" style={{ display: "grid", gridTemplateColumns: "repeat(2, minmax(0, 1fr))", gap: 12, marginBottom: 14 }}>
              {[["home", home], ["away", away]].map(([side, team]) => (
                <div key={side} style={{ ...card, marginBottom: 0 }}>
                  <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 12 }}>
                    <Badge t={team} size={24} /><span style={{ fontWeight: 700, fontSize: "var(--type-emphasis)" }}>{team.name}</span>
                  </div>
                  <button disabled={busy || !canRecord} onClick={() => recordGoal(side)} style={{ ...goalButton, opacity: canRecord ? 1 : 0.45 }}>+ Goal</button>
                  <button disabled={busy || !canCorrect} onClick={() => undoLast("goal", side)} style={{ ...undoButton, opacity: canCorrect ? 1 : 0.45 }}>Undo last goal</button>
                  <div style={{ display: "flex", gap: 8 }}>
                    <button disabled={busy || !canRecord} onClick={() => beginEvent("yellow", side)} style={{ ...half, background: "var(--admin-warning-bg)", color: "var(--admin-warning)", opacity: canRecord ? 1 : 0.45 }}>+ Yellow</button>
                    <button disabled={busy || !canRecord} onClick={() => beginEvent("red", side)} style={{ ...half, background: "var(--admin-danger-bg)", color: "var(--admin-danger)", opacity: canRecord ? 1 : 0.45 }}>+ Red</button>
                  </div>
                  <button disabled={busy || !canRecord} onClick={() => beginEvent("miss", side)} style={{ ...half, width: "100%", marginTop: 8, background: "var(--admin-warning-bg)", color: "var(--admin-warning)", opacity: canRecord ? 1 : 0.45 }}>Missed penalty</button>
                  <button disabled={busy || !canSubstitute} onClick={() => beginEvent("sub", side)} style={{ ...half, width: "100%", marginTop: 8, background: "var(--admin-inset)", color: "var(--admin-text)", opacity: canSubstitute ? 1 : 0.45 }}>Substitution</button>
                </div>
              ))}
            </div>
          )}

        </>
      )}
      {!isRetrospective && ["live", "ht"].includes(m.status) && (
        <div style={{ ...card, borderColor: "var(--admin-warning)" }}>
          <div style={label}>Record a completed match</div>
          <div style={{ color: "var(--admin-dim)", fontSize: "var(--type-label)", lineHeight: 1.5, marginBottom: 10 }}>
            Stop the automatic clock and open manual event-time controls immediately.
          </div>
          <button disabled={busy} onClick={switchToRetrospective} style={{ ...pill, width: "100%", background: "var(--admin-warning-solid)", color: "var(--admin-on-warning)" }}>Switch to completed-match recording</button>
        </div>
      )}

      {!isRetrospective && m.status !== "scheduled" && <div style={card}>
        <div style={label}>Match status</div>
        <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
          {actions.map((action) => (
            <button key={action.status} disabled={busy} onClick={() => changeStatus(action.status)}
              style={{ ...pill, background: action.primary ? "var(--admin-primary-bg)" : "var(--admin-inset)", color: action.primary ? "var(--admin-primary-fg)" : "var(--admin-text)" }}>{action.label}</button>
          ))}
          {role === "admin" && fullTimeLocked && (
            <button disabled={busy} onClick={deliberatelyReopen} style={{ ...pill, background: "var(--admin-warning-bg)", color: "var(--admin-warning)" }}>Reopen for correction</button>
          )}
        </div>
        {fullTimeLocked && <div style={{ color: "var(--admin-dim)", fontSize: "var(--type-label)", marginTop: 10 }}>The playing-time record is locked. Administrators can correct existing card records in Events without reopening the match.</div>}
        {m.status === "ft" && !m.locked_at && <div style={{ color: "var(--admin-warning)", fontSize: "var(--type-label)", marginTop: 10 }}>This result is deliberately reopened. Make the correction, then lock the playing-time record again.</div>}
      </div>}

      {["live", "et_live"].includes(m.status) && !isRetrospective && <ResyncMatchClock key={id} match={m} busy={busy} onSave={(period, seconds) => run(() => resyncLiveMatchClock(id, period, seconds))} />}

      {["live", "et_live"].includes(m.status) && !isRetrospective && (
        <div style={card}>
          <div style={label}>Stoppage time</div>
          <div style={{ color: "var(--admin-text)", fontSize: "var(--type-emphasis)", fontWeight: 700, marginBottom: 4 }}>
            {periodName(m.current_period)} · {announcedStoppageMinutes(m) > 0 ? `+${announcedStoppageMinutes(m)} announced` : "none announced"}
          </div>
          <div style={{ color: "var(--admin-dim)", fontSize: "var(--type-label)", marginBottom: 12 }}>
            Tap the minimum added time indicated by the referee. The clock will continue until you end the period.
          </div>
          <div style={{ display: "grid", gridTemplateColumns: "repeat(6, minmax(0, 1fr))", gap: 7 }}>
            {Array.from({ length: 11 }, (_, minutes) => (
              <button
                key={minutes}
                disabled={busy}
                onClick={() => setStoppageTime(minutes)}
                style={{
                  ...stoppageButton,
                  background: announcedStoppageMinutes(m) === minutes ? "var(--admin-primary-bg)" : "var(--admin-inset)",
                  color: announcedStoppageMinutes(m) === minutes ? "var(--admin-primary-fg)" : "var(--admin-text)",
                }}
              >
                {minutes === 0 ? "None" : `+${minutes}`}
              </button>
            ))}
          </div>
        </div>
      )}

      {!isRetrospective && m.status !== "scheduled" && <div className="admin-scoring-grid" style={{ display: "grid", gridTemplateColumns: "repeat(2, minmax(0, 1fr))", gap: 12, marginBottom: 14 }}>
        {[["home", home], ["away", away]].map(([side, team]) => (
          <div key={side} style={{ ...card, marginBottom: 0 }}>
            <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 12 }}>
              <Badge t={team} size={24} /><span style={{ fontWeight: 700, fontSize: "var(--type-emphasis)" }}>{team.name}</span>
            </div>
            <button disabled={busy || !canRecord} onClick={() => recordGoal(side)}
              style={{ ...goalButton, opacity: canRecord ? 1 : 0.45 }}>
              + Goal
            </button>
            <button disabled={busy || !canCorrect} onClick={() => undoLast("goal", side)}
              style={{ ...undoButton, opacity: canCorrect ? 1 : 0.45 }}>
              Undo last goal
            </button>
            <div style={{ display: "flex", gap: 8 }}>
              <button disabled={busy || !canRecord} onClick={() => beginEvent("yellow", side)} style={{ ...half, background: "var(--admin-warning-bg)", color: "var(--admin-warning)", opacity: canRecord ? 1 : 0.45 }}>+ Yellow</button>
              <button disabled={busy || !canRecord} onClick={() => beginEvent("red", side)} style={{ ...half, background: "var(--admin-danger-bg)", color: "var(--admin-danger)", opacity: canRecord ? 1 : 0.45 }}>+ Red</button>
            </div>
            <button disabled={busy || !canRecord} onClick={() => beginEvent("miss", side)} style={{ ...half, width: "100%", marginTop: 8, background: "var(--admin-warning-bg)", color: "var(--admin-warning)", opacity: canRecord ? 1 : 0.45 }}>Missed penalty</button>
            <button disabled={busy || !canSubstitute} onClick={() => { if (canChangeLiveLineup) openLiveLineup(side); else { setError(""); setSubFor({ side }); } }} style={{ ...half, width: "100%", marginTop: 8, background: "var(--admin-inset)", color: "var(--admin-text)", opacity: canSubstitute ? 1 : 0.45 }}>Substitution / positions</button>
          </div>
        ))}
      </div>}

      </section>
      <section id="match-panel-stats" aria-label="Statistics" hidden={section !== "stats"} className="admin-workspace-panel">
      <div style={card}>
        <MatchStatsBoard
          home={home}
          away={away}
          stats={stats}
          busy={busy}
          message={statsMessage}
          onChange={changeStat}
          onSave={saveStatistics}
        />
      </div>

      </section>
      <section id="match-panel-events" aria-label="Events" hidden={section !== "events"} className="admin-workspace-panel">
      {m.status === "ft" && role === "admin" && <p className="admin-workspace-message">Correct scorers and assists while the competition is ongoing. Revise event times or recorded cards without reopening the match. The final score and match lock will not change.</p>}
      {isRetrospective && (
          <div style={card}>
            <div style={label}>Recorded events</div>
            {events.length === 0 && <div style={{ color: "var(--admin-dim)", fontSize: "var(--type-body)", padding: "6px 0" }}>No events recorded. You may finish a match with no known events.</div>}
            {[...events].sort(lineupEventOrder).map((event) => (
              <EventRow key={event.id} event={event} match={m} locked={!canCorrect} goalLocked={!canAttributeGoal} cardLocked={!canCorrectCard || busy} onRemove={removeEvent} onAttributeGoal={openGoalAttribution} onAttributePlayer={openEventPlayerAttribution} onReviseCard={openCardCorrection} onReverseCard={reverseCard} timeLocked={!canCorrectEventTime || busy} onReviseTime={openEventTimeCorrection} />
            ))}
          </div>
      )}
      {!isRetrospective && <div style={card}>
        <div style={label}>Event log</div>
        {events.length === 0 && <div style={{ color: "var(--admin-dim)", fontSize: "var(--type-emphasis)", padding: "8px 0" }}>No events yet.</div>}
        {[...events].sort(lineupEventOrder).map((event) => (
          <EventRow key={event.id} event={event} match={m} locked={!canCorrect} goalLocked={!canAttributeGoal} cardLocked={!canCorrectCard || busy} onRemove={removeEvent} onAttributeGoal={openGoalAttribution} onAttributePlayer={openEventPlayerAttribution} onReviseCard={openCardCorrection} onReverseCard={reverseCard} timeLocked={!canCorrectEventTime || busy} onReviseTime={openEventTimeCorrection} />
        ))}
      </div>}

      </section>
      {role === "admin" && (
      <section id="match-panel-admin" aria-label="Administration" hidden={section !== "admin"} className="admin-workspace-panel">
        <MatchDecisionPanel match={m} home={homeTeam} away={awayTeam} busy={busy} onSubmit={submitMatchDecision} />

      </section>
      )}
      {pending?.type === "goal_attribution" && pendingGoalPools && (
        <GoalAttributionModal
          pending={pending}
          scoringTeam={pending.side === "home" ? home : away}
          opponentTeam={pending.side === "home" ? away : home}
          scoringPlayers={pendingGoalPools.scoring}
          opponentPlayers={pendingGoalPools.opponent}
          retrospective={isRetrospective}
          finished={m.status === "ft"}
          quickScoring={pendingGoalPools.quickScoring}
          quickOpponent={pendingGoalPools.quickOpponent}
          saveError={error}
          busy={busy}
          onCancel={() => !busy && setPending(null)}
          onSave={confirmGoalAttribution}
        />
      )}
      {pending?.type === "event_time" && (
        <EventTimeModal
          pending={pending}
          match={m}
          busy={busy}
          onCancel={() => !busy && setPending(null)}
          onContinue={continueTimedEvent}
        />
      )}
      {pending?.type === "event_player_attribution" && (
        <EventPlayerAttributionModal key={pending.event.id} event={pending.event} team={pending.side === "home" ? home : away}
          players={squads[sideTeamId(pending.side)] || []} allowQuick={quickTeam(sideTeamId(pending.side))}
          busy={busy} saveError={error} onCancel={() => !busy && setPending(null)} onSave={confirmEventPlayerAttribution} />
      )}
      {pending?.type === "event_time_correction" && (
        <EventTimeCorrection key={pending.event.id} event={pending.event} match={m}
          eventLabel={eventTypeTitle(pending.event.type)} teamName={pending.event.side === "home" ? home.name : away.name}
          currentMinute={scorerEventMinute(pending.event, m)} busy={busy} saveError={error}
          onCancel={() => !busy && setPending(null)} onSave={confirmEventTimeCorrection} />
      )}
      {pending?.type === "card_correction" && (
        <CardCorrectionModal key={pending.event.id} event={pending.event}
          sides={Object.fromEntries(["home", "away"].map(side => {
            const teamId = sideTeamId(side);
            return [side, {
              team: side === "home" ? home : away,
              players: (squads[teamId] || []).map(player => ({ ...player, number: savedLineups[teamId]?.numbers?.[player.id] ?? player.number })),
              allowQuick: quickTeam(teamId),
            }];
          }))}
          busy={busy} saveError={error} onCancel={() => !busy && setPending(null)} onSave={confirmCardCorrection} />
      )}
      {pending && !["goal_attribution", "event_time", "event_time_correction", "event_player_attribution", "card_correction"].includes(pending.type) && (
        <AttributionModal
          pending={pending}
          scoringTeam={pending.side === "home" ? home : away}
          allowQuick={quickTeam(sideTeamId(pending.side))}
          saveError={error}
          scoringSquad={pending.type === "miss" && !quickTeam(sideTeamId(pending.side))
            ? substitutionPools(pending.side, pending.timing ? { period: pending.timing.period, elapsed_seconds: pending.timing.elapsedSeconds, created_at: new Date().toISOString() } : null).onFieldPlayers
            : squads[sideTeamId(pending.side)] || []}
          opponentTeam={pending.side === "home" ? away : home}
          opponentSquad={squads[sideTeamId(pending.side === "home" ? "away" : "home")] || []}
          busy={busy}
          onCancel={() => !busy && setPending(null)}
          onChoose={commitPending}
        />
      )}
      {subFor && (
        <SubForm
          side={typeof subFor === "string" ? subFor : subFor.side}
          team={(typeof subFor === "string" ? subFor : subFor.side) === "home" ? home : away}
          pools={substitutionPools(typeof subFor === "string" ? subFor : subFor.side, subFor.timing ? { period: subFor.timing.period, elapsed_seconds: subFor.timing.elapsedSeconds, created_at: new Date().toISOString(), id: "~" } : null)}
          initialIncomingId={subFor.incomingId}
          initialOutgoingId={subFor.outgoingId}
          error={error}
          busy={busy}
          onCancel={() => !busy && setSubFor(null)}
          onSave={saveSub}
        />
      )}
    </div>
  );
}

function AdminMatchShell({ error, onRetry, backPath }) {
  return <div>
    <Link href={backPath} style={{ color: "var(--admin-dim)", fontSize: "var(--type-body)" }}>← {backPath === "/admin/matches" ? "All matches" : "Back to competition matches"}</Link>
    <div style={{ ...card, textAlign: "center", margin: "12px 0" }}>
      <div style={{ display: "flex", justifyContent: "center", alignItems: "center", gap: 18 }}>
        <div style={{ width: 44, height: 44, borderRadius: "50%", background: "var(--admin-secondary)" }} />
        <div style={{ width: 82, height: 24, borderRadius: 7, background: "var(--admin-secondary)" }} />
        <div style={{ width: 44, height: 44, borderRadius: "50%", background: "var(--admin-secondary)" }} />
      </div>
    </div>
    {error && <div style={{ ...card, color: "var(--admin-danger)" }}>
      <div style={{ fontSize: "var(--type-body)", fontWeight: 700 }}>{error}</div>
      <button onClick={onRetry} style={{ ...pill, marginTop: 12, background: "var(--admin-primary-bg)", color: "var(--admin-primary-fg)" }}>Try again</button>
    </div>}
  </div>;
}

function lineupValidationError(squad, lineup) {
  const starters = lineup.starters || [];
  const starterIds = starters.filter(Boolean);
  if (starterIds.length !== 11) return `Select exactly 11 starters. ${starterIds.length} of 11 are currently selected.`;
  if (new Set(starterIds).size !== starterIds.length) return "A player cannot occupy more than one position.";
  const selected = [...starterIds, ...(lineup.substitutes || [])];
  if (new Set(selected).size !== selected.length) return "A player cannot be selected twice.";
  if (selected.some((id) => !squad.some((player) => player.id === id))) return "Every selected player must belong to the squad.";
  return lineupNumberError(lineup);
}

function LineupTeamEditor({ team, squad, lineup, busy, disabled, message, onFormationChange, onStarterChange, onStarterSwap, onSubstituteChange, onNumberChange, onCaptainChange, onDraftSubstitute, onReset, onSave }) {
  const [selectedSwapSlot, setSelectedSwapSlot] = useState(null);
  const [draggedSlot, setDraggedSlot] = useState(null);
  const starters = lineup.starters || Array(11).fill(null);
  const substitutes = lineup.substitutes || [];
  const formation = lineup.formation || DEFAULT_FORMATION;
  const slots = getFormationSlots(formation);
  const numberedSquad = squad.map((player) => ({ ...player, number: lineup.numbers?.[player.id] || null }));
  const playerById = Object.fromEntries(numberedSquad.map((player) => [player.id, player]));
  const selectedStarterIds = starters.filter(Boolean);
  const selectedSubstitutes = numberedSquad.filter((player) => substitutes.includes(player.id));
  const reserves = numberedSquad.filter((player) => !selectedStarterIds.includes(player.id) && !substitutes.includes(player.id));
  const validationError = lineupValidationError(squad, lineup);
  const captainId = eligibleCaptainId(starters, lineup.captainId);
  const selectedStarter = selectedSwapSlot == null ? null : playerById[starters[selectedSwapSlot]];
  const success = /saved|published|reset/i.test(message || "");

  function selectSwapSlot(slotIndex) {
    if (disabled || !starters[slotIndex]) return;
    if (selectedSwapSlot == null) {
      setSelectedSwapSlot(slotIndex);
      return;
    }
    if (selectedSwapSlot === slotIndex) {
      setSelectedSwapSlot(null);
      return;
    }
    onStarterSwap(selectedSwapSlot, slotIndex);
    setSelectedSwapSlot(null);
  }

  function dropOnSlot(slotIndex) {
    if (draggedSlot == null || draggedSlot === slotIndex || disabled) return;
    onStarterSwap(draggedSlot, slotIndex);
    setDraggedSlot(null);
    setSelectedSwapSlot(null);
  }

  return (
    <section style={{ background: "var(--admin-inset)", border: "1px solid var(--admin-divider)", borderRadius: 12, padding: 12, minWidth: 0 }}>
      <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 12 }}>
        <Badge t={team} size={28} />
        <div style={{ minWidth: 0, flex: 1 }}>
          <strong style={{ display: "block", color: "var(--admin-text)", fontSize: "var(--type-body)", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{team.name}</strong>
          <span style={{ color: "var(--admin-dim)", fontSize: "var(--type-caption)" }}>{selectedStarterIds.length} of 11 starters, {selectedSubstitutes.length} substitutes, {reserves.length} reserves</span>
        </div>
      </div>

      <label style={{ display: "block", color: "var(--admin-dim)", fontSize: "var(--type-caption)", fontWeight: 700, marginBottom: 6 }}>FORMATION</label>
      <select disabled={disabled} value={formation} onChange={(event) => onFormationChange(event.target.value)} style={{ ...finp, marginBottom: 12 }}>
        {FORMATION_OPTIONS.map((formationOption) => <option key={formationOption} value={formationOption}>{formationOption}</option>)}
      </select>

      <div style={{ color: "var(--admin-dim)", fontSize: "var(--type-badge)", lineHeight: 1.45, marginBottom: 8 }}>
        Tap a starter for captain and replacement options. Tap two starters or drag them to swap positions.
      </div>

      <div style={{ color: "var(--admin-text, #fff)", fontSize: "var(--type-caption)", fontWeight: 750, marginBottom: 8 }}>{captainId ? `Captain: ${playerById[captainId]?.name || "Selected"}` : "Captain not selected"}</div>
      <div className="admin-edit-pitch" style={{ position: "relative", height: "clamp(540px, 110vw, 580px)", maxHeight: 580, overflow: "hidden", borderRadius: 12, background: "var(--admin-pitch)", border: "1px solid var(--admin-pitch-line)" }}>
        <PitchMarkings />
        {slots.map((slot) => {
          const playerId = starters[slot.index] || "";
          const player = playerById[playerId];
          const options = numberedSquad.filter((candidate) => candidate.id === playerId
            || (!selectedStarterIds.includes(candidate.id) && !substitutes.includes(candidate.id)));
          return (
            <label
              key={`${formation}-${slot.index}`}
              onDragOver={(event) => event.preventDefault()}
              onDrop={(event) => { event.preventDefault(); dropOnSlot(slot.index); }}
              style={{
                position: "absolute",
                left: `clamp(10%, ${slot.x}%, 90%)`,
                top: `${slot.y}%`,
                width: "min(108px, 18%)",
                transform: "translate(-50%, -50%)",
                textAlign: "center",
                zIndex: 2,
              }}
            >
              <span
                role={player ? "button" : undefined}
                tabIndex={player && !disabled ? 0 : undefined}
                draggable={Boolean(player && !disabled)}
                onDragStart={() => setDraggedSlot(slot.index)}
                onDragEnd={() => setDraggedSlot(null)}
                aria-label={player ? `Player actions for ${player.name}` : undefined}
                aria-pressed={player ? selectedSwapSlot === slot.index : undefined}
                onClick={(event) => { event.preventDefault(); selectSwapSlot(slot.index); }}
                onKeyDown={(event) => {
                  if (event.key === "Enter" || event.key === " ") {
                    event.preventDefault();
                    selectSwapSlot(slot.index);
                  }
                }}
                className="inline-flex items-center justify-center rounded-full"
                style={{ position: "relative", width: 44, height: 44, background: player ? team.color : "var(--admin-pitch-control)", "--slot-ink": player ? readableAdminTextColor(team.color) : "var(--admin-on-pitch)", color: "var(--slot-ink)", border: selectedSwapSlot === slot.index ? "3px solid var(--admin-pitch-selection)" : "2px solid rgba(255,255,255,.35)", boxShadow: selectedSwapSlot === slot.index ? "0 0 0 3px rgba(79,194,99,.22)" : "0 2px 6px rgba(0,0,0,.45)", fontSize: "var(--type-badge)", fontWeight: 850, cursor: player && !disabled ? "grab" : "default" }}
              >
                {player?.number ?? slot.label}
                {player && player.id === captainId && <CaptainBadge style={{ position: "absolute", top: -4, right: -5 }} />}
              </span>
              <select
                disabled={disabled}
                aria-label={`${slot.label} player`}
                value={playerId}
                onChange={(event) => { setSelectedSwapSlot(null); onStarterChange(slot.index, event.target.value); }}
                style={{ display: "block", width: "100%", height: 44, marginTop: 3, padding: "0 4px", border: "1px solid var(--admin-control-border)", borderRadius: 7, background: "var(--admin-pitch-control)", color: "var(--admin-on-pitch)", fontSize: "var(--type-badge)", fontWeight: 750, textAlign: "center", outline: "none" }}
              >
                <option value="">{slot.label}</option>
                {options.map((candidate) => <option key={candidate.id} value={candidate.id}>{candidate.number != null ? `${candidate.number} ` : ""}{candidate.name}</option>)}
              </select>
            </label>
          );
        })}
      </div>

      {selectedStarter && <LineupPlayerActions key={selectedStarter.id} player={selectedStarter} isCaptain={captainId === selectedStarter.id} canCaptain
        disabled={disabled || busy} substitutes={selectedSubstitutes} swaps={numberedSquad.filter((p) => selectedStarterIds.includes(p.id) && p.id !== selectedStarter.id)}
        onCaptain={() => { onCaptainChange(selectedStarter.id); setSelectedSwapSlot(null); }}
        onSubstitute={(incomingId) => { onDraftSubstitute(selectedStarter.id, incomingId); setSelectedSwapSlot(null); }}
        onSwap={(targetId) => { onStarterSwap(selectedSwapSlot, starters.indexOf(targetId)); setSelectedSwapSlot(null); }}
        onCancel={() => setSelectedSwapSlot(null)} />}
      <LineupRoleGroup
        title="SUBSTITUTES"
        count={selectedSubstitutes.length}
        players={selectedSubstitutes}
        disabled={disabled}
        actionLabel={selectedStarter ? "Replace selected starter" : "Move to reserves"}
        tone="substitute"
        emptyText="No substitutes selected. Add eligible players from the reserves below."
        onPlayerAction={(playerId) => { if (selectedStarter) { onDraftSubstitute(selectedStarter.id, playerId); setSelectedSwapSlot(null); } else onSubstituteChange(playerId); }}
      />
      <LineupRoleGroup
        title="RESERVES"
        count={reserves.length}
        players={reserves}
        disabled={disabled}
        actionLabel="Add to substitutes"
        tone="reserve"
        emptyText="No reserve players available."
        onPlayerAction={onSubstituteChange}
      />

      <LineupShirtNumbers lineup={lineup} squad={squad} onChange={onNumberChange} disabled={disabled || busy} />
      {squad.length === 0 && <div style={{ color: "var(--admin-dim)", fontSize: "var(--type-label)", padding: "12px 0" }}>Add players to this team’s squad before selecting a lineup.</div>}
      {validationError && <div role="alert" style={{ color: "var(--admin-warning)", fontSize: "var(--type-caption)", lineHeight: 1.4, marginTop: 10 }}>{validationError}</div>}
      <div style={{ display: "grid", gridTemplateColumns: "minmax(0, .8fr) minmax(0, 1.2fr)", gap: 8, marginTop: 12 }}>
        <button type="button" disabled={disabled || busy} onClick={() => { setSelectedSwapSlot(null); onReset(); }} style={{ ...pill, background: "transparent", color: "var(--admin-dim)", opacity: disabled || busy ? 0.45 : 1 }}>Reset draft</button>
        <button type="button" disabled={disabled || busy || Boolean(validationError)} onClick={onSave} style={{ ...pill, background: "var(--admin-primary-bg)", color: "var(--admin-primary-fg)", opacity: disabled || busy || validationError ? 0.45 : 1 }}>{busy ? "Saving…" : "Save and publish"}</button>
      </div>
      {message && <div role="status" style={{ color: success ? "var(--admin-accent)" : "var(--admin-danger)", fontSize: "var(--type-caption)", marginTop: 8, lineHeight: 1.4 }}>{message}</div>}
    </section>
  );
}

function LiveLineupEditor({ team, state, disabled, ready, onRetry, onSwap, onSubstitute, onCaptain }) {
  const [selected, setSelected] = useState(null);
  const players = Object.fromEntries(state.squad.map((player) => [player.id, player]));
  const slots = getFormationSlots(state.formation);
  const activeSelection = state.slots.includes(selected) || state.bench.includes(selected) ? selected : null;
  const selectedPlayer = players[activeSelection];
  const selectedOnField = Boolean(activeSelection && state.slots.includes(activeSelection));
  function choose(playerId) {
    if (disabled || !playerId) return;
    if (activeSelection === playerId) { setSelected(null); return; }
    const action = lineupTapAction(activeSelection, playerId, state.slots, state.bench);
    if (!action) { setSelected(playerId); return; }
    setSelected(null);
    if (action.type === "swap") onSwap(action.first, action.second);
    else onSubstitute(action.incomingId, action.outgoingId);
  }
  const playerLabel = (player) => [player?.number, player?.name].filter(Boolean).join(" ");
  return <section style={{ background: "var(--admin-inset, #0E0F11)", border: "1px solid var(--admin-border, #2A2C30)", borderRadius: 12, padding: 12, minWidth: 0 }}>
    <div className="flex items-center gap-2" style={{ marginBottom: 12 }}>
      <Badge t={team} size={28} />
      <div><strong>{team.name}</strong><div style={{ fontSize: "var(--type-caption)", color: "var(--admin-muted, #8E939B)" }}>{state.slots.filter(Boolean).length} on pitch · {state.formation}</div></div>
    </div>
    <p style={{ fontSize: "var(--type-caption)", lineHeight: 1.5, marginBottom: 10 }}>
      {activeSelection ? `${players[activeSelection]?.name || "Player"} selected. Tap another on-field player to swap, or select an unused substitute to make a change.` : "Tap a player for actions. Tap two on-field players to swap positions, or an on-field player and a substitute to make a change."}
    </p>
    <div style={{ color: "var(--admin-text, #fff)", fontSize: "var(--type-caption)", fontWeight: 750, marginBottom: 8 }}>{state.captainId ? `Captain: ${players[state.captainId]?.name || "Selected"}` : "No current captain. Select a player on the pitch."}</div>
    {!ready && <button type="button" style={{ ...pill, marginBottom: 10, background: "var(--admin-primary-bg)", color: "var(--admin-primary-fg)" }} onClick={onRetry}>Retry live lineup</button>}
    <div className="admin-edit-pitch" style={{ position: "relative", height: "clamp(420px, 105vw, 530px)", overflow: "hidden", borderRadius: 12, background: "var(--admin-pitch)", border: "1px solid var(--admin-pitch-line)" }}>
      <PitchMarkings />
      {slots.map((slot) => {
        const playerId = state.slots[slot.index];
        const player = players[playerId];
        return <button key={slot.index} type="button" disabled={disabled || !player} onClick={() => choose(playerId)} aria-label={player ? playerLabel(player) + ", " + slot.label : slot.label + ", empty"} aria-pressed={Boolean(player && activeSelection === playerId)}
          style={{ position: "absolute", zIndex: 2, left: `clamp(10%, ${slot.x}%, 90%)`, top: `${slot.y}%`, transform: "translate(-50%, -50%)", width: "min(105px, 19%)", minHeight: 44, textAlign: "center", color: "var(--admin-on-pitch)", background: "transparent" }}>
          <span style={{ position: "relative", display: "inline-flex", alignItems: "center", justifyContent: "center", width: 40, height: 40, borderRadius: "50%", fontWeight: 800, fontSize: "var(--type-label)", background: player ? team.color : "var(--admin-pitch-control)", color: player ? readableAdminTextColor(team.color) : "var(--admin-on-pitch)", border: activeSelection === playerId && player ? "3px solid #E8FFEF" : "2px solid rgba(255,255,255,.5)", boxShadow: activeSelection === playerId && player ? "0 0 0 3px #4FC263" : "none" }}>{player?.number || slot.label}{player && player.id === state.captainId && <CaptainBadge style={{ position: "absolute", top: -4, right: -5 }} />}</span>
          <span style={{ display: "block", background: "var(--admin-pitch-name)", color: "var(--admin-on-pitch)", borderRadius: 4, marginTop: 4, fontSize: "var(--type-caption)", fontWeight: 700, lineHeight: 1.25, overflowWrap: "anywhere" }}>{player?.display_name || player?.name || "Vacant"}</span>
        </button>;
      })}
    </div>
    {selectedPlayer && <LineupPlayerActions key={selectedPlayer.id} player={selectedPlayer}
      isCaptain={state.captainId === selectedPlayer.id} canCaptain={selectedOnField} disabled={disabled}
      substitutes={selectedOnField ? state.availableSubstitutes : state.onFieldPlayers}
      substituteLabel={selectedOnField ? "Choose replacement" : "Choose player to replace"}
      swaps={selectedOnField ? state.onFieldPlayers.filter((p) => p.id !== selectedPlayer.id) : []}
      onCaptain={async () => { if (await onCaptain(selectedPlayer.id)) setSelected(null); }}
      onSubstitute={(targetId) => choose(targetId)}
      onSwap={selectedOnField ? (targetId) => choose(targetId) : undefined}
      onCancel={() => setSelected(null)} />}
    <div style={{ fontWeight: 750, marginBlock: "14px 8px" }}>Available substitutes ({state.bench.length})</div>
    <div style={{ display: "flex", flexWrap: "wrap", gap: 8 }}>
      {state.availableSubstitutes.map((player) => <button key={player.id} type="button" disabled={disabled} aria-pressed={activeSelection === player.id} onClick={() => choose(player.id)} style={{ minHeight: 44, padding: "8px 10px", borderRadius: 8, border: activeSelection === player.id ? "2px solid var(--admin-accent)" : "1px solid var(--admin-border, #3A3E44)", background: activeSelection === player.id ? "var(--admin-selected)" : "var(--admin-inset, #161719)", color: activeSelection === player.id ? "var(--admin-accent)" : "var(--admin-text, #fff)", fontWeight: 650 }}>{playerLabel(player)}</button>)}
    </div>
    {!state.bench.length && <p style={{ color: "var(--admin-muted, #8E939B)", fontSize: "var(--type-caption)" }}>No unused announced substitutes remain.</p>}
    {activeSelection && <button type="button" onClick={() => setSelected(null)} style={{ ...pill, marginTop: 10, background: "transparent", color: "var(--admin-text, #fff)" }}>Clear selection</button>}
  </section>;
}

function LineupRoleGroup({ title, count, players, disabled, actionLabel, tone, emptyText, onPlayerAction }) {
  const groupedPlayers = groupPlayersByPosition(players);
  const isSubstitute = tone === "substitute";
  return (
    <div style={{ marginTop: 14 }}>
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8, marginBottom: 7 }}>
        <span style={{ color: "var(--admin-dim)", fontSize: "var(--type-badge)", fontWeight: 800 }}>{title}</span>
        <span style={{ color: "var(--admin-dim)", fontSize: "var(--type-badge)", fontWeight: 750 }}>{count}</span>
      </div>
      {groupedPlayers.map((group) => (
        <div key={group.key} style={{ marginTop: 9 }}>
          <div style={{ color: "var(--admin-dim)", fontSize: "var(--type-badge)", fontWeight: 800, marginBottom: 5 }}>{group.label.toUpperCase()}</div>
          <div style={{ display: "flex", flexWrap: "wrap", gap: 7 }}>
            {group.players.map((player) => (
              <button
                key={player.id}
                type="button"
                disabled={disabled}
                aria-label={`${actionLabel}: ${player.name}`}
                onClick={() => onPlayerAction(player.id)}
                style={{ minHeight: 34, padding: "6px 9px", borderRadius: 9, border: isSubstitute ? "1px solid var(--admin-accent)" : "1px solid var(--admin-divider)", background: isSubstitute ? "var(--admin-selected)" : "var(--admin-inset)", color: isSubstitute ? "var(--admin-accent)" : "var(--admin-dim)", fontSize: "var(--type-badge)", fontWeight: 750, opacity: disabled ? 0.45 : 1, cursor: disabled ? "not-allowed" : "pointer" }}
              >
                {player.number != null ? `${player.number} ` : ""}{player.name}
              </button>
            ))}
          </div>
        </div>
      ))}
      {players.length === 0 && <div style={{ color: "var(--admin-dim)", fontSize: "var(--type-badge)", lineHeight: 1.45, padding: "4px 0" }}>{emptyText}</div>}
    </div>
  );
}

function PitchMarkings() {
  const line = "rgba(255,255,255,.34)";
  return (
    <div aria-hidden="true" style={{ position: "absolute", inset: 10, border: `1px solid ${line}`, pointerEvents: "none" }}>
      <span style={{ position: "absolute", left: 0, right: 0, top: "50%", borderTop: `1px solid ${line}` }} />
      <span style={{ position: "absolute", width: 76, height: 76, left: "50%", top: "50%", transform: "translate(-50%, -50%)", border: `1px solid ${line}`, borderRadius: "50%" }} />
      <span style={{ position: "absolute", width: 150, height: 62, left: "50%", top: 0, transform: "translateX(-50%)", border: `1px solid ${line}`, borderTop: 0 }} />
      <span style={{ position: "absolute", width: 70, height: 24, left: "50%", top: 0, transform: "translateX(-50%)", border: `1px solid ${line}`, borderTop: 0 }} />
      <span style={{ position: "absolute", width: 150, height: 62, left: "50%", bottom: 0, transform: "translateX(-50%)", border: `1px solid ${line}`, borderBottom: 0 }} />
      <span style={{ position: "absolute", width: 70, height: 24, left: "50%", bottom: 0, transform: "translateX(-50%)", border: `1px solid ${line}`, borderBottom: 0 }} />
    </div>
  );
}

function readableAdminTextColor(color) {
  return contrastInk(color);
}

function MatchStatsBoard({ home, away, stats, busy, message, onChange, onSave }) {
  const rows = [
    ["Ball possession (%)", "home_possession", "away_possession"],
    ["Total shots", "home_total_shots", "away_total_shots"],
    ["Shots on target", "home_shots_on_target", "away_shots_on_target"],
    ["Corners", "home_corners", "away_corners"],
    ["Fouls", "home_fouls", "away_fouls"],
    ["Offsides", "home_offsides", "away_offsides"],
    ["Yellow cards", "home_yellow_cards", "away_yellow_cards"],
    ["Red cards", "home_red_cards", "away_red_cards"],
  ];
  return (
    <div>
      <div style={label}>Match statistics</div>
      <div className="admin-stats-grid" style={{ display: "grid", gridTemplateColumns: "minmax(56px, 88px) minmax(0, 1fr) minmax(56px, 88px)", gap: 8, alignItems: "center" }}>
        <span className="inline-flex justify-center"><Badge t={home} size={32} /></span>
        <span />
        <span className="inline-flex justify-center"><Badge t={away} size={32} /></span>
        {rows.map(([rowLabel, homeKey, awayKey]) => (
          <div key={rowLabel} style={{ display: "contents" }}>
            <input aria-label={`${home.name}: ${rowLabel}`} disabled={busy} type="number" min="0" max={rowLabel === "Ball possession (%)" ? 100 : undefined} value={stats[homeKey]} onChange={(event) => onChange(homeKey, event.target.value)} style={statInput} />
            <span style={{ color: "var(--admin-dim)", fontSize: "var(--type-body)", textAlign: "center" }}>{rowLabel}</span>
            <input aria-label={`${away.name}: ${rowLabel}`} disabled={busy} type="number" min="0" max={rowLabel === "Ball possession (%)" ? 100 : undefined} value={stats[awayKey]} onChange={(event) => onChange(awayKey, event.target.value)} style={statInput} />
          </div>
        ))}
      </div>
      <button disabled={busy} onClick={onSave} style={{ ...pill, marginTop: 14, background: "var(--admin-inset)", color: "var(--admin-text)" }}>{busy ? "Saving…" : "Save stats"}</button>
      {message && <div style={{ color: message === "Stats saved." ? "var(--admin-accent)" : "var(--admin-danger)", fontSize: "var(--type-label)", marginTop: 8 }}>{message}</div>}
    </div>
  );
}

function KitPicker({ label: kitLabel, team, color, onChange }) {
  const selectedColor = normalizeKitColor(color, team.color || "#18A558");
  return (
    <div style={{ display: "block", background: "var(--admin-inset)", border: "1px solid var(--admin-divider)", borderRadius: 12, padding: 12, cursor: "pointer" }}>
      <span style={{ display: "block", color: "var(--admin-dim)", fontSize: "var(--type-caption)", fontWeight: 700, marginBottom: 8 }}>{kitLabel}</span>
      <span style={{ display: "flex", alignItems: "center", gap: 10 }}>
        <KitShirt color={selectedColor} />
        <Badge t={team} size={30} />
        <span style={{ minWidth: 0, flex: 1 }}>
          <strong style={{ display: "block", color: "var(--admin-text)", fontSize: "var(--type-body)", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{team.name}</strong>

        </span>
      </span>
      <AdminColourPicker label={`${kitLabel} colour`} value={selectedColor} onChange={onChange} />
    </div>
  );
}

function KitShirt({ color }) {
  return (
    <svg aria-hidden="true" viewBox="0 0 64 64" width="46" height="46" style={{ flex: "0 0 auto", filter: "none" }}>
      <path d="M21 8 9 14 3 28l10 5 5-8v31h28V25l5 8 10-5-6-14-12-6c-2 5-6 8-11 8S23 13 21 8Z" fill={color} stroke="#FFFFFF" strokeOpacity="0.35" strokeWidth="2" strokeLinejoin="round" />
      <path d="M21 8c2 5 6 8 11 8s9-3 11-8" fill="none" stroke="#FFFFFF" strokeOpacity="0.55" strokeWidth="2" />
    </svg>
  );
}

function RecordingModeAction({ primary = false, title, note, onClick, disabled }) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      style={{ minHeight: 100, padding: 12, borderRadius: 12, border: `1px solid ${primary ? "var(--admin-accent)" : "var(--admin-divider)"}`, background: primary ? "var(--admin-selected)" : "var(--admin-inset)", color: "var(--admin-text)", textAlign: "left", cursor: disabled ? "not-allowed" : "pointer", opacity: disabled ? 0.5 : 1 }}
    >
      <span style={{ display: "block", fontSize: "var(--type-body)", fontWeight: 800, color: "var(--admin-text)" }}>{title}</span>
      <span style={{ display: "block", color: "var(--admin-dim)", fontSize: "var(--type-caption)", lineHeight: 1.45, marginTop: 5 }}>{note}</span>
      <span style={{ display: "block", color: "var(--admin-accent)", fontSize: "var(--type-caption)", fontWeight: 800, marginTop: 8 }}>Open controls →</span>
    </button>
  );
}

function statusActions(status, locked, retrospective = false, period = 0) {
  if (["awarded", "cancelled", "postponed"].includes(status)) return [];
  if (status === "scheduled") return [{ status: "live", label: "Kick off", primary: true }];
  if (retrospective && status === "live" && Number(period) <= 1) return [{ status: "ht", label: "Go to half time" }, { status: "ft", label: "Finish recording now", primary: true }];
  if (retrospective && status === "live") return [{ status: "ft", label: "Finish match", primary: true }];
  if (retrospective && status === "ht") return [{ status: "live", label: "Start second half" }, { status: "ft", label: "Finish recording now", primary: true }];
  if (retrospective && status === "ft" && !locked) return [{ status: "ft", label: "Lock full time", primary: true }];
  if (retrospective) return [];
  if (status === "live") return [{ status: "ht", label: "Half time" }, { status: "ft", label: "Full time", primary: true }];
  if (status === "ht") return [{ status: "live", label: "Start second half", primary: true }, { status: "ft", label: "End match" }];
  if (status === "et_live") return [{ status: "et_ht", label: "Extra-time break" }, { status: "ft", label: "Full time", primary: true }];
  if (status === "et_ht") return [{ status: "et_live", label: "Resume extra time", primary: true }, { status: "ft", label: "End match" }];
  if (status === "ft" && !locked) return [{ status: "ft", label: "Lock full time", primary: true }];
  return [{ status: "et_live", label: "Start extra time" }];
}

function clockStatus(match, now) {
  const shootout = shootoutSummary(match);
  if (shootout) return shootout.phase === "complete" ? `FULL TIME · ${shootout.message.toUpperCase()}` : shootout.message.toUpperCase();
  if (match.status === "awarded") return "RESULT AWARDED";
  if (match.status === "cancelled") return "MATCH CANCELLED";
  if (match.status === "postponed") return "MATCH POSTPONED";
  if (match.operation_mode === "retrospective" && match.status === "live") return Number(match.current_period || 1) > 1 ? "RECORDING SECOND HALF" : "RECORDING FIRST HALF";
  if (match.operation_mode === "retrospective" && match.status === "ht") return "RECORDING · HALF TIME";
  if (match.status === "live") return `LIVE ${formatMatchClock(match, now)}`;
  if (match.status === "et_live") return `EXTRA TIME ${formatMatchClock(match, now)}`;
  if (match.status === "ht") return `HALF TIME · ${formatMatchClock(match, now)}`;
  if (match.status === "et_ht") return `EXTRA-TIME BREAK · ${formatMatchClock(match, now)}`;
  if (match.status === "ft" && !match.locked_at) return "FULL TIME · REOPENED";
  if (match.status === "ft") return "FULL TIME · LOCKED";
  return "SCHEDULED";
}

function periodName(period) {
  if (period === 1) return "First half";
  if (period === 2) return "Second half";
  if (period === 3) return "First half of extra time";
  if (period === 4) return "Second half of extra time";
  return "Current period";
}

function scorerEventMinute(event, match) {
  const duration = Number(match.competition?.match_duration_minutes || 90);
  const extraTime = Number(match.competition?.extra_time_minutes || 30);
  const period = Number(event.period || 1);
  const minute = Number(event.display_minute ?? event.minute ?? 1);
  const periodEnd = period === 1 ? duration / 2
    : period === 2 ? duration
    : period === 3 ? duration + extraTime / 2
    : duration + extraTime;
  return minute > periodEnd ? `${periodEnd}+${minute - periodEnd}′` : `${minute}′`;
}

function EventRow({ event, match, locked, goalLocked = locked, cardLocked = locked, onRemove, onAttributeGoal, onAttributePlayer, onReviseCard, onReverseCard, timeLocked = locked, onReviseTime }) {
  const emoji = event.type === "goal" ? "⚽" : event.type === "yellow" ? "🟨" : event.type === "red" ? "🟥" : event.type === "miss" ? "❌" : "🔁";
  const isCard = event.type === "yellow" || event.type === "red";
  const eventName = event.player
    || (event.recipient_type === "team_official" ? "Team official" : event.type === "goal" ? "Scorer not recorded" : event.type === "miss" ? "Penalty taker not recorded" : "Player not recorded");
  const cardLabel = event.card_type === "second_yellow" ? "Second yellow"
    : event.type === "red" ? "Straight red"
    : event.type === "yellow" ? "Yellow card"
    : null;
  const reasonLabel = event.card_reason ? CARD_REASON_LABELS[event.card_reason] : null;
  return (
    <div style={{ display: "flex", alignItems: "center", gap: 10, padding: "9px 0", borderTop: "1px solid var(--admin-divider)" }}>
      {EVENT_TIME_TYPES.includes(event.type) && !timeLocked ? (
        <button type="button" onClick={() => onReviseTime(event)} aria-label={`Revise event time, currently ${scorerEventMinute(event, match)}`} style={{ background: "none", border: "none", color: "var(--admin-text)", width: 50, flexShrink: 0, minHeight: 44, padding: 0, textAlign: "left", cursor: "pointer" }}>
          <span style={{ display: "block", fontFamily: "monospace", fontSize: "var(--type-body)" }}>{scorerEventMinute(event, match)}</span>
          <span style={{ display: "block", color: "var(--admin-accent)", fontSize: "var(--type-caption)" }}>Revise time</span>
        </button>
      ) : <span style={{ fontFamily: "monospace", color: "var(--admin-dim)", width: 46, flexShrink: 0, fontSize: "var(--type-body)" }}>{scorerEventMinute(event, match)}</span>}
      <span style={{ fontSize: "var(--type-emphasis)" }}>{emoji}</span>
      {event.type === "sub" ? (
        <span style={{ flex: 1, fontSize: "var(--type-emphasis)" }}><span style={{ color: "var(--admin-accent)" }}>{event.player}</span> <span style={{ color: "var(--admin-dim)" }}>for</span> <span style={{ color: "var(--admin-danger)" }}>{event.assist}</span></span>
      ) : (
        <span style={{ flex: 1, minWidth: 0, fontSize: "var(--type-emphasis)", color: "var(--admin-text)" }}>
          <span style={{ display: "block" }}>{eventName}{event.type === "goal" ? ` · ${goalTypeLabel(event.goal_type)}` : event.type === "miss" ? " · Missed penalty" : isCard ? ` · ${cardLabel}` : ""}</span>
          {event.type === "goal" && event.assist && <span style={{ display: "block", color: "var(--admin-dim)", fontSize: "var(--type-label)", marginTop: 2 }}>Assist by {event.assist}</span>}
          {isCard && reasonLabel && <span style={{ display: "block", color: "var(--admin-dim)", fontSize: "var(--type-label)", marginTop: 2 }}>{reasonLabel}</span>}
        </span>
      )}
      <span style={{ color: "var(--admin-dim)", fontSize: "var(--type-label)", width: 42 }}>{event.side}</span>
      {event.type === "goal" && (
        <button disabled={goalLocked} onClick={() => onAttributeGoal(event)} style={{ background: "none", border: "none", color: goalLocked ? "var(--admin-dim)" : "var(--admin-accent)", cursor: goalLocked ? "not-allowed" : "pointer", fontSize: "var(--type-label)", maxWidth: 92, minHeight: 44 }}>
          {event.player ? "Edit goal" : "Add scorer / assist"}
        </button>
      )}
      {event.type === "miss" && (
        <button type="button" disabled={goalLocked} onClick={() => onAttributePlayer(event)} style={{ background: "none", border: "none", color: goalLocked ? "var(--admin-dim)" : "var(--admin-accent)", fontSize: "var(--type-label)", minHeight: 44 }}>{event.player ? "Edit player" : "Add player"}</button>
      )}
      {isCard ? (
        <span style={{ display: "flex", flexDirection: "column", flexShrink: 0 }}>
          <button type="button" disabled={cardLocked} onClick={() => onReviseCard(event)} style={{ background: "none", border: "none", color: cardLocked ? "var(--admin-dim)" : "var(--admin-accent)", fontSize: "var(--type-label)", minHeight: 44 }}>Revise card</button>
          <button type="button" disabled={cardLocked} onClick={() => onReverseCard(event)} style={{ background: "none", border: "none", color: cardLocked ? "var(--admin-dim)" : "var(--admin-danger)", fontSize: "var(--type-label)", minHeight: 44 }}>Reverse card</button>
        </span>
      ) : (
        <button disabled={locked} onClick={() => onRemove(event.id)} style={{ background: "none", border: "none", color: locked ? "var(--admin-dim)" : "var(--admin-dim)", cursor: locked ? "not-allowed" : "pointer", fontSize: "var(--type-label)" }}>Delete</button>
      )}
    </div>
  );
}

function parseRetrospectiveTime(minuteValue, secondValue, match) {
  const minuteText = String(minuteValue || "").trim().replace(/['′\s]/g, "");
  const matchResult = minuteText.match(/^(\d{1,3})(?:\+(\d{1,2}))?$/);
  if (!matchResult) return { error: "Enter a minute such as 23, 45+2 or 90+4." };
  const duration = Number(match.competition?.match_duration_minutes || 90);
  const half = duration / 2;
  const baseMinute = Number(matchResult[1]);
  const addedMinute = Number(matchResult[2] || 0);
  const seconds = Number(secondValue || 0);
  if (!Number.isInteger(half) || baseMinute < 1 || baseMinute > duration + 45) {
    return { error: `The minute must be between 1 and ${duration}+45.` };
  }
  if (!Number.isInteger(seconds) || seconds < 0 || seconds > 59) {
    return { error: "Seconds must be between 0 and 59." };
  }
  if (addedMinute > 0 && ![half, duration].includes(baseMinute)) {
    return { error: `Added time must be entered as ${half}+n or ${duration}+n.` };
  }
  const displayMinute = baseMinute + addedMinute;
  const period = addedMinute > 0 ? (baseMinute === half ? 1 : 2) : (baseMinute <= half ? 1 : 2);
  return {
    displayMinute,
    elapsedSeconds: Math.max(0, (displayMinute - 1) * 60 + seconds),
    period,
  };
}

function eventTypeTitle(type) {
  if (type === "goal") return "goal";
  if (type === "yellow") return "yellow card";
  if (type === "red") return "red card";
  if (type === "miss") return "missed penalty";
  return "substitution";
}

function EventTimeModal({ pending, match, busy, onCancel, onContinue }) {
  const half = Number(match.competition?.match_duration_minutes || 90) / 2;
  const [minute, setMinute] = useState(Number(match.current_period || 1) > 1 ? String(half + 1) : "1");
  const [seconds, setSeconds] = useState("0");
  const [timeError, setTimeError] = useState("");

  function submit(event) {
    event.preventDefault();
    const timing = parseRetrospectiveTime(minute, seconds, match);
    if (timing.error) {
      setTimeError(timing.error);
      return;
    }
    onContinue(timing);
  }

  return (
    <div style={overlay} onClick={onCancel}>
      <form onSubmit={submit} role="dialog" aria-modal="true" aria-label="Enter event time" style={{ background: "var(--admin-card)", border: "1px solid var(--admin-divider)", borderRadius: 16, padding: 18, width: "100%", maxWidth: 390 }} onClick={(event) => event.stopPropagation()}>
        <strong style={{ display: "block", fontSize: "var(--type-subheading)" }}>When did the {eventTypeTitle(pending.eventType)} happen?</strong>
        <div style={{ color: "var(--admin-dim)", fontSize: "var(--type-label)", lineHeight: 1.45, marginTop: 5, marginBottom: 14 }}>
          Enter the official match minute. Added time can be written as {half}+2 or {half * 2}+4.
        </div>
        <div style={{ display: "grid", gridTemplateColumns: "minmax(0, 1fr) 110px", gap: 10 }}>
          <label style={flabel}>Minute
            <input autoFocus value={minute} onChange={(event) => { setMinute(event.target.value); setTimeError(""); }} placeholder={`${half}+2`} style={{ ...finp, display: "block", marginTop: 6 }} />
          </label>
          <label style={flabel}>Seconds
            <input type="number" min="0" max="59" value={seconds} onChange={(event) => { setSeconds(event.target.value); setTimeError(""); }} style={{ ...finp, display: "block", marginTop: 6 }} />
          </label>
        </div>
        {timeError && <div role="alert" style={{ color: "var(--admin-danger)", fontSize: "var(--type-label)", marginTop: 10 }}>{timeError}</div>}
        <button type="submit" disabled={busy} style={{ width: "100%", marginTop: 14, padding: 11, borderRadius: 9, border: "none", background: "var(--admin-primary-bg)", color: "var(--admin-primary-fg)", fontWeight: 800, opacity: busy ? 0.45 : 1 }}>{busy ? "Saving…" : "Continue"}</button>
        <button type="button" disabled={busy} onClick={onCancel} style={{ width: "100%", marginTop: 8, padding: 10, borderRadius: 9, border: "1px solid var(--admin-divider)", background: "transparent", color: "var(--admin-text)" }}>Cancel</button>
      </form>
    </div>
  );
}

function GoalAttributionModal({ pending, scoringTeam, opponentTeam, scoringPlayers, opponentPlayers, retrospective, finished, quickScoring, quickOpponent, saveError, busy, onCancel, onSave }) {
  const event = pending.event || {};
  const initialGoalType = event.goal_type === "direct_goal" ? "normal_goal" : event.goal_type || "normal_goal";
  const [goalType, setGoalType] = useState(initialGoalType);
  const [selectedPlayer, setSelectedPlayer] = useState(() => {
    const players = initialGoalType === "own_goal" ? opponentPlayers : scoringPlayers;
    return players.find((player) => event.player_id ? player.id === event.player_id : player.name === event.player) || null;
  });
  const [selectedAssist, setSelectedAssist] = useState(() => scoringPlayers.find((player) => event.assist_player_id ? player.id === event.assist_player_id : player.name === event.assist) || null);
  const [quickName, setQuickName] = useState(() => !selectedPlayer && (initialGoalType === "own_goal" ? quickOpponent : quickScoring) ? event.player || "" : "");
  const [quickNumber, setQuickNumber] = useState("");
  const [quickAssist, setQuickAssist] = useState(() => !selectedAssist && quickScoring ? event.assist || "" : "");
  const [query, setQuery] = useState("");
  const [secondsLeft, setSecondsLeft] = useState(() => Math.max(0, 60 - Math.floor((Date.now() - new Date(pending.recordedAt).getTime()) / 1000)));
  const scorerTeam = goalType === "own_goal" ? opponentTeam : scoringTeam;
  const allowQuick = goalType === "own_goal" ? quickOpponent : quickScoring;
  const eligibleScorers = goalType === "own_goal" ? opponentPlayers : scoringPlayers;
  const filteredScorers = eligibleScorers.filter((player) => player.name.toLowerCase().includes(query.trim().toLowerCase()));
  const assistOptions = scoringPlayers.filter((player) => player.id !== selectedPlayer?.id);

  useEffect(() => {
    const updateTimer = () => setSecondsLeft(Math.max(0, 60 - Math.floor((Date.now() - new Date(pending.recordedAt).getTime()) / 1000)));
    const timer = window.setInterval(updateTimer, 1000);
    updateTimer();
    return () => window.clearInterval(timer);
  }, [pending.recordedAt]);

  function changeGoalType(nextGoalType) {
    setGoalType(nextGoalType);
    setSelectedPlayer(null);
    setSelectedAssist(null);
    setQuery("");
    setQuickName(""); setQuickNumber(""); setQuickAssist("");
  }

  return (
    <div style={overlay} onClick={onCancel}>
      <div role="dialog" aria-modal="true" aria-label="Add goal details" style={{ background: "var(--admin-card)", border: "1px solid var(--admin-divider)", borderRadius: 16, padding: 18, width: "100%", maxWidth: 440, maxHeight: "90vh", overflow: "auto" }} onClick={(modalEvent) => modalEvent.stopPropagation()}>
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 12, marginBottom: 4 }}>
          <div style={{ display: "flex", alignItems: "center", gap: 9 }}><Badge t={scoringTeam} size={30} /><strong>Goal recorded</strong></div>
          <span style={{ color: secondsLeft > 0 ? "var(--admin-accent)" : "var(--admin-warning)", fontSize: "var(--type-label)", fontWeight: 750 }}>{finished ? "Full time" : secondsLeft > 0 ? `00:${String(secondsLeft).padStart(2, "0")}` : "Still editable"}</span>
        </div>
        <div style={{ color: "var(--admin-dim)", fontSize: "var(--type-label)", lineHeight: 1.45, marginBottom: 14 }}>
          {finished ? "Correct the existing goal without reopening the match or sending a notification." : retrospective ? "Record the known scorer before publishing the completed match." : "The team goal is already recorded. Add the scorer while play continues."} {allowQuick ? "Select a player or enter a new name." : "Select an eligible on-field player."}
        </div>

        <div style={{ ...flabel, marginTop: 0 }}>Goal type</div>
        <div style={{ display: "grid", gridTemplateColumns: "repeat(2, minmax(0, 1fr))", gap: 7, marginBottom: 14 }}>
          {GOAL_TYPES.map((item) => {
            const selected = goalType === item.value;
            return <button type="button" key={item.value} disabled={busy} onClick={() => changeGoalType(item.value)} style={{ ...playerButton, justifyContent: "center", background: selected ? "var(--admin-primary-bg)" : "var(--admin-inset)", color: selected ? "var(--admin-primary-fg)" : "var(--admin-text)", borderColor: selected ? "var(--admin-accent)" : "var(--admin-divider)", fontWeight: 800 }}>{item.label}</button>;
          })}
        </div>

        <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 8 }}>
          <Badge t={scorerTeam} size={24} />
          <span style={{ color: "var(--admin-text)", fontSize: "var(--type-body)" }}>{goalType === "own_goal" ? `Own-goal scorer from ${opponentTeam.name}` : `Scorer from ${scoringTeam.name}`}</span>
        </div>
        <input autoFocus value={query} onChange={(inputEvent) => setQuery(inputEvent.target.value)} placeholder={allowQuick ? "Search existing players" : "Search on-field players"} style={{ ...finp, marginBottom: 8 }} />
        <div style={{ display: "grid", gap: 7 }}>
          {filteredScorers.map((player) => (
            <button type="button" key={player.id} disabled={busy} onClick={() => { setSelectedPlayer(player); setQuickName(""); setQuickNumber(""); if (selectedAssist?.id === player.id) setSelectedAssist(null); }} style={{ ...playerButton, borderColor: selectedPlayer?.id === player.id ? "var(--admin-accent)" : "var(--admin-divider)", background: selectedPlayer?.id === player.id ? "var(--admin-selected)" : "var(--admin-inset)" }}>
              <span style={{ color: "var(--admin-dim)", width: 28 }}>{player.number ?? ""}</span><span>{player.name}</span>
            </button>
          ))}
          {!allowQuick && eligibleScorers.length === 0 && <div role="alert" style={{ color: "var(--admin-danger)", fontSize: "var(--type-label)", lineHeight: 1.45, padding: "8px 0" }}>{retrospective ? "No players are registered for this squad. Add the player to the team squad, or leave this goal without a player name." : "No eligible on-field players were found. Publish a complete lineup before kick-off, or leave this goal without a player name."}</div>}
          {eligibleScorers.length > 0 && filteredScorers.length === 0 && <div style={{ color: "var(--admin-dim)", fontSize: "var(--type-label)", padding: "8px 0" }}>No on-field player matches that search.</div>}
        </div>
        {allowQuick && <div style={{ marginTop: 10, display: "grid", gap: 6 }}>
          <label style={flabel}>New scorer name<input value={quickName} maxLength={100} placeholder="Full name" onChange={e => { setQuickName(e.target.value); setSelectedPlayer(null); }} style={finp} /></label>
          {quickName.trim() && <label style={flabel}>Shirt number (optional)<input type="number" min="1" max="99" value={quickNumber} onChange={e => setQuickNumber(e.target.value)} style={finp} /></label>}
          <small>Existing exact names are reused. A new name creates an unverified player profile.</small>
        </div>}
        <button type="button" disabled={busy} onClick={() => { setSelectedPlayer(null); setQuickName(""); setQuickNumber(""); }} style={{ ...playerButton, width: "100%", marginTop: 9, color: "var(--admin-warning)", borderColor: !selectedPlayer ? "var(--admin-warning)" : "var(--admin-divider)" }}>Leave player name unconfirmed</button>

        {goalType === "normal_goal" && (
          <div style={{ marginTop: 14 }}>
            <label htmlFor="confirmed-goal-assist" style={flabel}>Assist, optional</label>
            <select id="confirmed-goal-assist" value={selectedAssist?.id || ""} onChange={(selectEvent) => { setSelectedAssist(assistOptions.find((player) => player.id === selectEvent.target.value) || null); setQuickAssist(""); }} style={finp}>
              <option value="">No assist</option>
              {assistOptions.map((player) => <option key={player.id} value={player.id}>{player.number != null ? `${player.number} ` : ""}{player.name}</option>)}
            </select>
            {quickScoring && <label style={flabel}>Or enter a new assister<input value={quickAssist} maxLength={100} onChange={e => { setQuickAssist(e.target.value); setSelectedAssist(null); }} style={finp} /></label>}
          </div>
        )}
        {saveError && <p role="alert" style={{ color: "var(--admin-danger)" }}>{saveError}</p>}
        <button type="button" disabled={busy || (quickAssist.trim() && quickAssist.trim().length < 2) || (quickName.trim() && (quickName.trim().length < 2 || (quickNumber !== "" && (!Number.isInteger(Number(quickNumber)) || Number(quickNumber)<1 || Number(quickNumber)>99))))} onClick={() => onSave({ player: selectedPlayer, assist: goalType === "normal_goal" ? selectedAssist : null, goalType, quickName: allowQuick ? quickName.trim() : "", quickNumber: quickName.trim() && quickNumber ? Number(quickNumber) : null, quickAssist: goalType === "normal_goal" && quickScoring ? quickAssist.trim() : "" })} style={{ width: "100%", marginTop: 14, padding: 11, borderRadius: 9, border: "none", background: "var(--admin-primary-bg)", color: "var(--admin-primary-fg)", fontWeight: 800, cursor: busy ? "not-allowed" : "pointer", opacity: busy ? 0.45 : 1 }}>{busy ? "Saving…" : "Save goal details"}</button>
        <button type="button" disabled={busy} onClick={onCancel} style={{ width: "100%", marginTop: 8, padding: 10, borderRadius: 9, border: "1px solid var(--admin-divider)", background: "transparent", color: "var(--admin-text)", cursor: "pointer" }}>Close for now</button>
      </div>
    </div>
  );
}

function EventPlayerAttributionModal({ event, team, players, allowQuick, busy, saveError, onCancel, onSave }) {
  const existing = players.find(p => p.id === event.player_id) || players.find(p => p.name === event.player);
  const [playerId, setPlayerId] = useState(existing?.id || "");
  const [name, setName] = useState(!existing && allowQuick ? event.player || "" : "");
  const [number, setNumber] = useState("");
  const valid = Boolean(playerId || (allowQuick && name.trim().length >= 2 && (number === "" || (Number.isInteger(Number(number)) && Number(number) >= 1 && Number(number) <= 99))));
  const eventLabel = event.type === "yellow" ? "Yellow card" : event.type === "red" ? "Red card" : "Missed penalty";
  return <div style={overlay} onClick={onCancel}>
    <div role="dialog" aria-modal="true" aria-label={`Edit ${eventLabel.toLowerCase()} player`} style={{ background: "var(--admin-card)", border: "1px solid var(--admin-divider)", borderRadius: 16, padding: 18, width: "100%", maxWidth: 440, maxHeight: "90vh", overflow: "auto", color: "var(--admin-text)" }} onClick={e => e.stopPropagation()}>
      <div style={{ display: "flex", gap: 9, alignItems: "center" }}><Badge t={team} size={30} /><strong>{eventLabel} · {team.name}</strong></div>
      <p style={{ color: "var(--admin-dim)", fontSize: "var(--type-label)" }}>Attribute this existing event. The match score, event minute and card type will not change.</p>
      <label style={flabel}>Existing player<select value={playerId} disabled={busy} onChange={e => { setPlayerId(e.target.value); setName(""); setNumber(""); }} style={finp}><option value="">Choose player</option>{players.map(p => <option key={p.id} value={p.id}>{p.number != null ? `${p.number} ` : ""}{p.name}</option>)}</select></label>
      {allowQuick ? <><label style={flabel}>Or enter player name<input value={name} disabled={busy} maxLength={100} onChange={e => { setName(e.target.value); setPlayerId(""); }} placeholder="Full name" style={finp} /></label>{name.trim() && <label style={flabel}>Shirt number (optional)<input type="number" min="1" max="99" value={number} disabled={busy} onChange={e => setNumber(e.target.value)} style={finp} /></label>}</> : <p style={{ color: "var(--admin-dim)", fontSize: "var(--type-label)" }}>New names require quick registration and no published lineup for this team.</p>}
      {saveError && <p role="alert" style={{ color: "var(--admin-danger)" }}>{saveError}</p>}
      <button type="button" disabled={busy || !valid} onClick={() => onSave({ playerId, name: allowQuick && !playerId ? name.trim() : "", number: name.trim() && number !== "" ? Number(number) : null })} style={{ ...pill, width: "100%", minHeight: 44, background: "var(--admin-primary-bg)", color: "var(--admin-primary-fg)", opacity: busy || !valid ? 0.5 : 1 }}>{busy ? "Saving…" : "Save player"}</button>
      <button type="button" disabled={busy} onClick={onCancel} style={{ ...pill, width: "100%", marginTop: 8, minHeight: 44, background: "transparent", color: "var(--admin-text)" }}>Cancel</button>
    </div>
  </div>;
}

function CardCorrectionModal({ event, sides, busy, saveError, onCancel, onSave }) {
  const initialSide = event.side === "away" ? "away" : "home";
  const initialTeam = sides[initialSide];
  const namedMatches = initialTeam.players.filter(p => p.name === event.player);
  const existingId = event.player_id || (namedMatches.length === 1 ? namedMatches[0].id : "");
  const [side, setSide] = useState(initialSide);
  const [cardType, setCardType] = useState(event.card_type || (event.type === "yellow" ? "yellow" : "straight_red"));
  const [reason, setReason] = useState(event.card_reason || "none");
  const [recipient, setRecipient] = useState(event.recipient_type === "team_official" ? "__official" : existingId || (!event.player ? "__unknown" : initialTeam.allowQuick ? "__quick" : ""));
  const [name, setName] = useState(!existingId && initialTeam.allowQuick ? event.player || "" : "");
  const [number, setNumber] = useState("");
  const team = sides[side];
  const quick = recipient === "__quick";
  const existingPlayer = team.players.some(p => p.id === recipient);
  const valid = existingPlayer || recipient === "__official" || recipient === "__unknown"
    || (quick && team.allowQuick && name.trim().length >= 2 && (number === "" || (Number.isInteger(Number(number)) && Number(number) >= 1 && Number(number) <= 99)));
  const reasons = cardType === "yellow" ? YELLOW_CARD_REASONS : RED_CARD_REASONS;
  function changeTeam(value) {
    setSide(value);
    setRecipient("");
    setName("");
    setNumber("");
  }
  function changeCardType(value) {
    setCardType(value);
    setReason("none");
  }
  function submit() {
    onSave({
      side, cardType,
      cardReason: cardType === "second_yellow" || reason === "none" ? null : reason,
      recipientType: recipient === "__official" ? "team_official" : "player",
      playerId: existingPlayer ? recipient : null,
      name: quick ? name.trim() : null,
      number: quick && number !== "" ? Number(number) : null,
    });
  }
  return <div style={overlay} onClick={onCancel}>
    <div role="dialog" aria-modal="true" aria-label="Revise card" style={{ background: "var(--admin-card)", border: "1px solid var(--admin-divider)", borderRadius: 16, padding: 18, width: "100%", maxWidth: 440, maxHeight: "90dvh", overflow: "auto", color: "var(--admin-text)" }} onClick={e => e.stopPropagation()}>
      <div style={{ display: "flex", gap: 9, alignItems: "center" }}><Badge t={team.team} size={30} /><strong>Revise card</strong></div>
      <p style={{ color: "var(--admin-dim)", fontSize: "var(--type-label)" }}>Originally recorded for {event.player || (event.recipient_type === "team_official" ? "a team official" : "an unidentified player")}. Correct the details without changing the match score or event minute.</p>
      <label style={flabel}>Team<select value={side} disabled={busy} onChange={e => changeTeam(e.target.value)} style={finp}><option value="home">{sides.home.team.name}</option><option value="away">{sides.away.team.name}</option></select></label>
      <label style={flabel}>Card<select value={cardType} disabled={busy} onChange={e => changeCardType(e.target.value)} style={finp}><option value="yellow">Yellow card</option><option value="straight_red">Straight red</option><option value="second_yellow">Second yellow (red)</option></select></label>
      <label style={flabel}>Recipient<select value={recipient} disabled={busy} onChange={e => { setRecipient(e.target.value); setName(""); setNumber(""); }} style={finp}>
        <option value="">Choose recipient</option>
        <option value="__unknown">Player not identified</option>
        <option value="__official">Team official</option>
        {team.players.map(p => <option key={p.id} value={p.id}>{p.number != null && p.number !== "" ? `${p.number} ` : ""}{p.name}</option>)}
        {team.allowQuick && <option value="__quick">Enter a new player name</option>}
      </select></label>
      {quick && team.allowQuick && <>
        <label style={flabel}>Player name<input value={name} disabled={busy} maxLength={100} onChange={e => setName(e.target.value)} style={finp} /></label>
        <label style={flabel}>Shirt number (optional)<input type="number" min="1" max="99" value={number} disabled={busy} onChange={e => setNumber(e.target.value)} style={finp} /></label>
      </>}
      {cardType !== "second_yellow" && <label style={flabel}>Reason<select value={reason} disabled={busy} onChange={e => setReason(e.target.value)} style={finp}>
        {!reasons.some(item => item.value === reason) && <option value={reason}>{CARD_REASON_LABELS[reason] || reason.replaceAll("_", " ")}</option>}
        {reasons.map(item => <option key={item.value} value={item.value}>{item.label}</option>)}
      </select></label>}
      {saveError && <p role="alert" style={{ color: "var(--admin-danger)" }}>{saveError}</p>}
      <button type="button" disabled={busy || !valid} onClick={submit} style={{ ...pill, width: "100%", marginTop: 14, minHeight: 44, background: "var(--admin-primary-bg)", color: "var(--admin-primary-fg)", opacity: busy || !valid ? 0.5 : 1 }}>{busy ? "Saving…" : "Save correction"}</button>
      <button type="button" disabled={busy} onClick={onCancel} style={{ ...pill, width: "100%", marginTop: 8, minHeight: 44, background: "transparent", color: "var(--admin-text)" }}>Cancel</button>
    </div>
  </div>;
}

function AttributionModal({ pending, scoringTeam, scoringSquad, opponentTeam, opponentSquad, allowQuick, saveError, busy, onCancel, onChoose }) {
  const [query, setQuery] = useState("");
  const [goalType, setGoalType] = useState(pending.goalType || "normal_goal");
  const [cardType, setCardType] = useState(pending.type === "yellow" ? "yellow" : "straight_red");
  const [cardReason, setCardReason] = useState("none");
  const [recipientType, setRecipientType] = useState("player");
  const [selectedPlayer, setSelectedPlayer] = useState(null);
  const [selectedAssist, setSelectedAssist] = useState(null);
  const [hasChosenRecipient, setHasChosenRecipient] = useState(false);
  const [quickName, setQuickName] = useState("");
  const [quickNumber, setQuickNumber] = useState("");
  const quickValid = !quickName.trim() || (quickName.trim().length >= 2 && (!quickNumber || (Number.isInteger(Number(quickNumber)) && Number(quickNumber)>=1 && Number(quickNumber)<=99)));
  const isGoal = pending.type === "goal";
  const isCard = pending.type === "yellow" || pending.type === "red";
  const isMissedPenalty = pending.type === "miss";
  const scorerTeam = isGoal && goalType === "own_goal" ? opponentTeam : scoringTeam;
  const scorerSquad = isGoal && goalType === "own_goal" ? opponentSquad : scoringSquad;
  const filtered = scorerSquad.filter((player) => player.name.toLowerCase().includes(query.trim().toLowerCase())).slice(0, 12);
  const assistOptions = scoringSquad.filter((player) => player.id !== selectedPlayer?.id);
  const title = pending.type === "goal" ? "Who scored?" : pending.type === "yellow" ? "Record yellow card" : pending.type === "red" ? "Record red card" : "Record missed penalty";
  const reasonOptions = pending.type === "yellow" ? YELLOW_CARD_REASONS : RED_CARD_REASONS;
  const canSubmitCard = isCard && hasChosenRecipient && (cardType === "second_yellow" || cardReason !== "");

  function chooseGoalType(nextGoalType) {
    setGoalType(nextGoalType);
    setSelectedPlayer(null);
    setSelectedAssist(null);
    setHasChosenRecipient(false);
    setQuery("");
  }

  function chooseScorer(player) {
    setSelectedPlayer(player);
    setQuickName(""); setQuickNumber("");
    setHasChosenRecipient(true);
    if (player?.id === selectedAssist?.id) setSelectedAssist(null);
  }

  function chooseRecipientType(nextRecipientType) {
    setRecipientType(nextRecipientType);
    setSelectedPlayer(null);
    setQuickName(""); setQuickNumber("");
    setHasChosenRecipient(nextRecipientType === "team_official");
    setQuery("");
  }

  function submitGoal() {
    if (!hasChosenRecipient || busy) return;
    onChoose({
      player: selectedPlayer,
      assist: goalType === "normal_goal" ? selectedAssist : null,
      goalType,
    });
  }

  function submitCard() {
    if (!canSubmitCard || busy || !quickValid) return;
    onChoose({
      player: recipientType === "player" ? selectedPlayer : null,
      cardType,
      cardReason: cardType === "second_yellow" || cardReason === "none" ? null : cardReason,
      recipientType,
      quickName: recipientType === "player" ? quickName.trim() : "",
      quickNumber: quickName.trim() && quickNumber ? Number(quickNumber) : null,
    });
  }

  function submitMissedPenalty() {
    if (!hasChosenRecipient || busy) return;
    if (!quickValid) return;
    onChoose({ player: selectedPlayer, quickName: quickName.trim(), quickNumber: quickName.trim() && quickNumber ? Number(quickNumber) : null });
  }

  return (
    <div style={overlay} onClick={onCancel}>
      <div role="dialog" aria-modal="true" aria-label={title} style={{ background: "var(--admin-card)", border: "1px solid var(--admin-divider)", borderRadius: 16, padding: 18, width: "100%", maxWidth: 420, maxHeight: "88vh", overflow: "auto" }} onClick={(event) => event.stopPropagation()}>
        <div style={{ display: "flex", alignItems: "center", gap: 10, marginBottom: 4 }}><Badge t={scorerTeam} size={30} /><strong>{title}</strong></div>
        <div style={{ color: "var(--admin-dim)", fontSize: "var(--type-label)", lineHeight: 1.45, marginBottom: 12 }}>
          {isGoal
            ? goalType === "own_goal"
              ? `The goal benefits ${scoringTeam.name}. Select the scorer from ${opponentTeam.name}.`
              : "The score is shown immediately and is saved after this confirmation."
            : isMissedPenalty
              ? "Select the penalty taker if the name is known. The score will not change."
              : "Select the recipient and the official booking reason. Choose no reason recorded only when the reason is unavailable."}
        </div>

        {isGoal && (
          <>
            <div style={{ ...flabel, marginTop: 0 }}>Goal type</div>
            <div style={{ display: "grid", gridTemplateColumns: "repeat(2, minmax(0, 1fr))", gap: 7, marginBottom: 14 }}>
              {GOAL_TYPES.map((item) => {
                const selected = goalType === item.value;
                return <button key={item.value} disabled={busy} onClick={() => chooseGoalType(item.value)} style={{ ...playerButton, justifyContent: "center", background: selected ? "var(--admin-primary-bg)" : "var(--admin-inset)", color: selected ? "var(--admin-primary-fg)" : "var(--admin-text)", borderColor: selected ? "var(--admin-accent)" : "var(--admin-divider)", fontWeight: 800 }}>{item.label}</button>;
              })}
            </div>
            <div style={flabel}>Scorer</div>
          </>
        )}

        {pending.type === "red" && (
          <>
            <div style={{ ...flabel, marginTop: 0 }}>Dismissal type</div>
            <div style={{ display: "grid", gridTemplateColumns: "repeat(2, minmax(0, 1fr))", gap: 7, marginBottom: 14 }}>
              {[
                { value: "straight_red", label: "Straight red" },
                { value: "second_yellow", label: "Second yellow" },
              ].map((item) => {
                const selected = cardType === item.value;
                return <button key={item.value} disabled={busy} onClick={() => { setCardType(item.value); setCardReason("none"); }} style={{ ...playerButton, justifyContent: "center", background: selected ? "var(--admin-danger-solid)" : "var(--admin-inset)", color: selected ? "var(--admin-on-danger)" : "var(--admin-text)", borderColor: selected ? "var(--admin-danger)" : "var(--admin-divider)", fontWeight: 800 }}>{item.label}</button>;
              })}
            </div>
          </>
        )}

        {isCard && (
          <>
            <div style={flabel}>Recipient</div>
            <div style={{ display: "grid", gridTemplateColumns: "repeat(2, minmax(0, 1fr))", gap: 7, marginBottom: 14 }}>
              {[
                { value: "player", label: "Player" },
                { value: "team_official", label: "Team official" },
              ].map((item) => {
                const selected = recipientType === item.value;
                return <button key={item.value} disabled={busy} onClick={() => chooseRecipientType(item.value)} style={{ ...playerButton, justifyContent: "center", borderColor: selected ? "var(--admin-accent)" : "var(--admin-divider)", background: selected ? "var(--admin-selected)" : "var(--admin-inset)", fontWeight: 800 }}>{item.label}</button>;
              })}
            </div>
          </>
        )}

        {(!isCard || recipientType === "player") && (
          <>
            <input autoFocus value={query} onChange={(event) => setQuery(event.target.value)} placeholder={isMissedPenalty ? "Search penalty taker" : "Search squad"} style={{ ...finp, marginBottom: 8 }} />
            <div style={{ display: "grid", gap: 7 }}>
              {filtered.map((player) => (
                <button key={player.id} disabled={busy} onClick={() => chooseScorer(player)} style={{ ...playerButton, borderColor: selectedPlayer?.id === player.id ? "var(--admin-accent)" : "var(--admin-divider)" }}>
                  <span style={{ color: "var(--admin-dim)", width: 28 }}>{player.number ?? ""}</span><span>{player.name}</span>
                </button>
              ))}
              {scorerSquad.length === 0 && <div style={{ color: "var(--admin-dim)", fontSize: "var(--type-body)", padding: "8px 0" }}>No players are registered for this squad.</div>}
            </div>
            {allowQuick && !isGoal && <div style={{ display: "grid", gap: 6, marginTop: 10 }}>
              <label style={flabel}>New player name<input value={quickName} maxLength={100} onChange={e => { setQuickName(e.target.value); setSelectedPlayer(null); setHasChosenRecipient(Boolean(e.target.value.trim())); }} style={finp} /></label>
              {quickName.trim() && <label style={flabel}>Shirt number (optional)<input type="number" min="1" max="99" value={quickNumber} onChange={e => setQuickNumber(e.target.value)} style={finp} /></label>}
            </div>}
            <button disabled={busy} onClick={() => chooseScorer(null)} style={{ ...playerButton, width: "100%", marginTop: 10, color: "var(--admin-warning)", borderColor: hasChosenRecipient && !selectedPlayer ? "var(--admin-warning)" : "var(--admin-divider)" }}>{isGoal ? "Record without scorer name" : isMissedPenalty ? "Record without penalty taker" : "Record without player name"}</button>
          </>
        )}

        {saveError && <p role="alert" style={{ color: "var(--admin-danger)" }}>{saveError}</p>}
        {isCard && cardType !== "second_yellow" && (
          <div style={{ marginTop: 14 }}>
            <label htmlFor="card-reason" style={flabel}>Reason</label>
            <select id="card-reason" value={cardReason} onChange={(event) => setCardReason(event.target.value)} style={finp}>
              <option value="" disabled>Select a reason</option>
              {reasonOptions.map((reason) => <option key={reason.value} value={reason.value}>{reason.label}</option>)}
            </select>
          </div>
        )}

        {isCard && cardType === "second_yellow" && (
          <div style={{ marginTop: 14, padding: 12, borderRadius: 9, background: "var(--admin-inset)", border: "1px solid var(--admin-divider)", color: "var(--admin-text)", fontSize: "var(--type-body)" }}>Reason: second booking</div>
        )}

        {isGoal && hasChosenRecipient && goalType === "normal_goal" && (
          <div style={{ marginTop: 14 }}>
            <label htmlFor="goal-assist" style={flabel}>Assist, optional</label>
            <select
              id="goal-assist"
              value={selectedAssist?.id || ""}
              onChange={(event) => setSelectedAssist(assistOptions.find((player) => player.id === event.target.value) || null)}
              style={finp}
            >
              <option value="">No assist</option>
              {assistOptions.map((player) => <option key={player.id} value={player.id}>{player.number ? `${player.number} ` : ""}{player.name}</option>)}
            </select>
          </div>
        )}

        {isGoal && (
          <button disabled={busy || !hasChosenRecipient} onClick={submitGoal} style={{ width: "100%", marginTop: 14, padding: 11, borderRadius: 9, border: "none", background: "var(--admin-primary-bg)", color: "var(--admin-primary-fg)", fontWeight: 800, cursor: busy || !hasChosenRecipient ? "not-allowed" : "pointer", opacity: busy || !hasChosenRecipient ? 0.45 : 1 }}>Record goal</button>
        )}
        {isCard && (
          <button disabled={busy || !canSubmitCard || !quickValid} onClick={submitCard} style={{ width: "100%", marginTop: 14, padding: 11, borderRadius: 9, border: "none", background: pending.type === "yellow" ? "var(--admin-warning-solid)" : "var(--admin-danger-solid)", color: pending.type === "yellow" ? "var(--admin-on-warning)" : "var(--admin-on-danger)", fontWeight: 800, cursor: busy || !canSubmitCard ? "not-allowed" : "pointer", opacity: busy || !canSubmitCard ? 0.45 : 1 }}>Record {pending.type === "yellow" ? "yellow card" : "red card"}</button>
        )}
        {isMissedPenalty && (
          <button disabled={busy || !hasChosenRecipient || !quickValid} onClick={submitMissedPenalty} style={{ width: "100%", marginTop: 14, padding: 11, borderRadius: 9, border: "none", background: "var(--admin-warning-solid)", color: "var(--admin-on-warning)", fontWeight: 800, cursor: busy || !hasChosenRecipient ? "not-allowed" : "pointer", opacity: busy || !hasChosenRecipient ? 0.45 : 1 }}>Record missed penalty</button>
        )}
        <button disabled={busy} onClick={onCancel} style={{ width: "100%", marginTop: 8, padding: 10, borderRadius: 9, border: "1px solid var(--admin-divider)", background: "transparent", color: "var(--admin-text)", cursor: "pointer" }}>Cancel and roll back</button>
      </div>
    </div>
  );
}

function SubForm({ side, team, pools, busy, onCancel, onSave, initialIncomingId = "", initialOutgoingId = "", error = "" }) {
  const [incomingId, setIncomingId] = useState(initialIncomingId);
  const [outgoingId, setOutgoingId] = useState(initialOutgoingId);
  const incomingPlayer = pools.availableSubstitutes.find((player) => player.id === incomingId);
  const outgoingPlayer = pools.onFieldPlayers.find((player) => player.id === outgoingId);
  const canSubmit = Boolean(incomingPlayer && outgoingPlayer);
  return (
    <div style={overlay} onClick={onCancel}>
      <div role="dialog" aria-modal="true" style={{ background: "var(--admin-card)", borderRadius: 14, padding: 18, width: "100%", maxWidth: 340 }} onClick={(event) => event.stopPropagation()}>
        <div style={{ fontWeight: 800, marginBottom: 12 }}>Substitution · {team.name}</div>
        <div style={{ color: "var(--admin-dim)", fontSize: "var(--type-caption)", lineHeight: 1.45, marginBottom: 10 }}>
          Only current on-field players can leave. Only announced substitutes can enter.
        </div>
        <label style={flabel}>Player going off</label>
        <select className="admin-player-choice" value={outgoingId} onChange={(event) => setOutgoingId(event.target.value)} style={finp}>
          <option value="">Select an on-field player</option>
          {groupPlayersByPosition(pools.onFieldPlayers).map((group) => (
            <optgroup key={group.key} label={group.label}>
              {group.players.map((player) => <option key={player.id} value={player.id}>{player.number != null ? `${player.number} ` : ""}{player.name}</option>)}
            </optgroup>
          ))}
        </select>
        <label style={flabel}>Player coming on</label>
        <select className="admin-player-choice" value={incomingId} onChange={(event) => setIncomingId(event.target.value)} style={finp}>
          <option value="">Select an announced substitute</option>
          {groupPlayersByPosition(pools.availableSubstitutes).map((group) => (
            <optgroup key={group.key} label={group.label}>
              {group.players.map((player) => <option key={player.id} value={player.id}>{player.number != null ? `${player.number} ` : ""}{player.name}</option>)}
            </optgroup>
          ))}
        </select>
        {error && <div role="alert" style={{ color: "var(--admin-danger)", fontSize: "var(--type-caption)", marginTop: 8 }}>{error}</div>}
        {pools.onFieldPlayers.length === 0 && <div role="alert" style={{ color: "var(--admin-danger)", fontSize: "var(--type-caption)", marginTop: 8 }}>Save the starting eleven before recording a substitution.</div>}
        {pools.onFieldPlayers.length > 0 && pools.availableSubstitutes.length === 0 && <div role="alert" style={{ color: "var(--admin-danger)", fontSize: "var(--type-caption)", marginTop: 8 }}>No announced substitutes are available for this team.</div>}
        <div style={{ display: "flex", gap: 10, marginTop: 12 }}>
          <button disabled={busy} onClick={onCancel} style={{ flex: 1, padding: 11, borderRadius: 9, border: "1px solid var(--admin-divider)", background: "transparent", color: "var(--admin-text)", cursor: "pointer" }}>Cancel</button>
          <button disabled={busy || !canSubmit} onClick={() => onSave(side, incomingPlayer, outgoingPlayer)} style={{ flex: 1, padding: 11, borderRadius: 9, border: "none", background: "var(--admin-primary-bg)", color: "var(--admin-primary-fg)", fontWeight: 800, cursor: busy || !canSubmit ? "not-allowed" : "pointer", opacity: busy || !canSubmit ? 0.45 : 1 }}>Add</button>
        </div>
      </div>
    </div>
  );
}

function Badge({ t, size = 40 }) {
  return <Crest logo={t.logo_url || t.logoUrl} color={t.color} label={t.display_name || t.displayName || t.name} size={size} ring="var(--admin-divider)" />;
}

function PreviewField({ label: fieldLabel, children }) {
  return <label style={{ display: "flex", flexDirection: "column", gap: 5 }}><span style={{ color: "var(--admin-dim)", fontSize: "var(--type-caption)", fontWeight: 650 }}>{fieldLabel}</span>{children}</label>;
}

const card = { background: "var(--admin-card)", border: "1px solid var(--admin-divider)", borderRadius: 14, padding: 16, marginBottom: 14 };
const label = { color: "var(--admin-text)", fontSize: "var(--type-subheading)", fontWeight: 700, marginBottom: 10 };
const pill = { padding: "8px 14px", borderRadius: 9, border: "1px solid var(--admin-divider)", fontSize: "var(--type-body)", fontWeight: 700, cursor: "pointer" };
const half = { flex: 1, padding: 10, borderRadius: 8, border: "1px solid var(--admin-divider)", fontSize: "var(--type-body)", fontWeight: 700, cursor: "pointer" };
const goalButton = { width: "100%", padding: 16, borderRadius: 10, border: "none", background: "var(--admin-primary-bg)", color: "var(--admin-primary-fg)", fontWeight: 800, fontSize: "var(--type-heading)", cursor: "pointer", marginBottom: 8 };
const undoButton = { width: "100%", padding: 8, borderRadius: 8, border: "1px solid var(--admin-divider)", background: "transparent", color: "var(--admin-dim)", fontSize: "var(--type-label)", cursor: "pointer", marginBottom: 10 };
const overlay = { position: "fixed", inset: 0, background: "rgba(0,0,0,.72)", display: "flex", alignItems: "center", justifyContent: "center", zIndex: 50, padding: 20 };
const flabel = { display: "block", color: "var(--admin-dim)", fontSize: "var(--type-label)", fontWeight: 600, margin: "8px 0 4px" };
const finp = { width: "100%", padding: 10, borderRadius: 9, border: "1px solid var(--admin-control-border)", background: "var(--admin-inset)", color: "var(--admin-text)", fontSize: "var(--type-emphasis)", outline: "none" };
const playerButton = { display: "flex", alignItems: "center", gap: 8, textAlign: "left", padding: "10px 11px", borderRadius: 9, border: "1px solid var(--admin-divider)", background: "var(--admin-inset)", color: "var(--admin-text)", cursor: "pointer", fontSize: "var(--type-emphasis)" };
const stoppageButton = { padding: "9px 4px", borderRadius: 8, border: "1px solid var(--admin-divider)", fontSize: "var(--type-label)", fontWeight: 800, cursor: "pointer" };
const statInput = { width: "100%", minWidth: 0, padding: "10px 6px", borderRadius: 9, border: "1px solid var(--admin-control-border)", background: "var(--admin-inset)", color: "var(--admin-text)", fontSize: "var(--type-emphasis)", textAlign: "center", outline: "none" };
