import { shootoutSummary } from "@/lib/shootout-phase.mjs";
import "server-only";
import { createClient } from "@supabase/supabase-js";
import webPush from "web-push";

function pushEnvironment() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  const publicKey = process.env.WEB_PUSH_VAPID_PUBLIC_KEY;
  const privateKey = process.env.WEB_PUSH_VAPID_PRIVATE_KEY;
  const subject = process.env.WEB_PUSH_CONTACT || "mailto:notifications@touchline.app";
  if (!url || !serviceKey || !publicKey || !privateKey) return null;
  return { url, serviceKey, publicKey, privateKey, subject };
}

export function pushIsConfigured() {
  return Boolean(pushEnvironment());
}

export function getVapidPublicKey() {
  return pushEnvironment()?.publicKey || null;
}

export function getPushAdminClient() {
  const environment = pushEnvironment();
  if (!environment) throw new Error("Match notifications are not configured.");
  return createClient(environment.url, environment.serviceKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}

export function sameOriginRequest(request) {
  const origin = request.headers.get("origin");
  return !origin || origin === new URL(request.url).origin;
}

export async function requireMatchScorer(request, matchId) {
  const authorization = request.headers.get("authorization") || "";
  const token = authorization.startsWith("Bearer ") ? authorization.slice(7).trim() : "";
  if (!token) throw new Error("Authentication is required.");

  const admin = getPushAdminClient();
  const { data: authData, error: authError } = await admin.auth.getUser(token);
  if (authError || !authData?.user) throw new Error("The scorer session is invalid.");

  const [{ data: profile }, { data: match, error: matchError }] = await Promise.all([
    admin.from("profiles").select("id,status").eq("id", authData.user.id).maybeSingle(),
    admin.from("matches").select("id,organization_id,home_id,away_id").eq("id", matchId).maybeSingle(),
  ]);
  if (matchError || !match) throw new Error("Match not found.");
  if (profile?.status !== "active") throw new Error("This Touchline account is not active.");

  const { data: membership } = await admin
    .from("organization_members")
    .select("role,active")
    .eq("organization_id", match.organization_id)
    .eq("user_id", authData.user.id)
    .maybeSingle();
  if (!membership?.active) throw new Error("You do not have access to this match.");

  if (membership.role !== "admin") {
    const { data: assignment } = await admin
      .from("match_scorers")
      .select("match_id")
      .eq("match_id", matchId)
      .eq("user_id", authData.user.id)
      .maybeSingle();
    if (!assignment) throw new Error("You are not assigned to score this match.");
  }
  return { admin, user: authData.user, match };
}

export async function sendWebPush(subscription, message) {
  const environment = pushEnvironment();
  if (!environment) throw new Error("Match notifications are not configured.");
  webPush.setVapidDetails(environment.subject, environment.publicKey, environment.privateKey);
  return webPush.sendNotification({
    endpoint: subscription.endpoint,
    keys: {
      p256dh: subscription.p256dh,
      auth: subscription.auth,
    },
  }, JSON.stringify(message), {
    TTL: 3600,
    urgency: "high",
    contentEncoding: "aes128gcm",
  });
}

function teamName(team) {
  return team?.display_name?.trim() || team?.name || "Team";
}

function eventMinute(event, competition) {
  const minute = Math.max(1, Number(event.display_minute ?? event.minute) || 1);
  const duration = competition?.match_duration_minutes ?? 90;
  const extra = competition?.extra_time_minutes ?? 30;
  const end = [duration / 2, duration, duration + extra / 2, duration + extra][(event.period || 1) - 1];
  return minute > end ? `${end}+${minute - end}'` : `${minute}'`;
}

export async function buildMatchNotification(admin, matchId, kind, eventId, previousStatus) {
  const { data: match, error: matchError } = await admin
    .from("matches")
    .select("id,home_id,away_id,status,home_score,away_score,match_round,home_penalties,away_penalties,live_shootout,competition:competition_id(match_duration_minutes,extra_time_minutes,competition_type)")
    .eq("id", matchId)
    .maybeSingle();
  if (matchError || !match) throw new Error("Match not found.");
  const { data: teams } = await admin.from("teams").select("id,name,display_name,logo_url").in("id", [match.home_id, match.away_id]);
  const home = teams?.find((team) => team.id === match.home_id);
  const away = teams?.find((team) => team.id === match.away_id);
  const homeName = teamName(home);
  const awayName = teamName(away);
  const score = `${Number(match.home_score) || 0} - ${Number(match.away_score) || 0}`;
  const url = `/match/${match.id}`;

  if (kind === "test") {
    return {
      title: "Touchline notification test",
      body: `${homeName} vs ${awayName}. Match notifications are working.`,
      url,
      tag: `match-${matchId}-test-${Date.now()}`,
    };
  }

  if (kind === "event" || kind === "scorer") {
    const { data: event, error: eventError } = await admin
      .from("events")
      .select("id,type,side,player,player_id,goal_type,minute,display_minute,period,home_score_after,away_score_after,historical_entry")
      .eq("id", eventId)
      .eq("match_id", matchId)
      .maybeSingle();
    if (eventError || !event) throw new Error("Match event not found.");
    if (event.historical_entry) return null;
    if (!["goal", "red", "miss"].includes(event.type) || !["home", "away"].includes(event.side)) return null;
    const playerName = event.player?.trim();
    if (kind === "scorer" && (event.type !== "goal" || !playerName)) return null;

    const eventTeam = event.side === "home" ? home : away;
    const homeScore = event.home_score_after ?? match.home_score ?? 0;
    const awayScore = event.away_score_after ?? match.away_score ?? 0;
    const goal = event.type === "goal";
    const scoreline = [
      homeName,
      goal && event.side === "home" ? `[${homeScore}]` : homeScore,
      "-",
      goal && event.side === "away" ? `[${awayScore}]` : awayScore,
      awayName,
    ].join(" ");
    const minute = eventMinute(event, match.competition);
    const attribution = playerName && event.goal_type === "own_goal" ? `Own goal by ${playerName}` : playerName;
    const { data: player } = event.player_id
      ? await admin.from("players").select("photo_url").eq("id", event.player_id).maybeSingle()
      : {};
    const title = {
      goal: `${teamName(eventTeam)} scores!`,
      red: `${teamName(eventTeam)} received a red card`,
      miss: `${teamName(eventTeam)} missed a penalty`,
    };
    return {
      title: title[event.type],
      body: [attribution ? `${minute} ${attribution}` : minute, scoreline].join("\n"),
      image: player?.photo_url || eventTeam?.logo_url || undefined,
      url,
      tag: `match-${matchId}-event-${event.id}${goal ? "-goal" : ""}`,
      renotify: kind !== "scorer",
    };
  }

  const shootout = shootoutSummary(match);
  if (shootout) return {
    title: shootout.phase === "complete" ? "Finished on penalties" : shootout.phase === "live" ? "Penalty shootout in progress" : "Going to penalties",
    body: `${homeName} ${score} ${awayName}${shootout.home !== null ? ` (Pen ${shootout.home}-${shootout.away})` : ""}`,
    url,
    tag: `match-${matchId}-penalties-${shootout.phase}`,
  };
  const titles = {
    live: previousStatus === "joined" ? "Match in progress" : previousStatus === "ht" ? "Second half begins" : "Kick-off",
    ht: "Half-time",
    et_live: previousStatus === "et_ht" ? "Extra time resumes" : "Extra time begins",
    et_ht: "Extra-time break",
    ft: "Finished",
    awarded: "Result awarded",
    postponed: "Postponed",
    cancelled: "Cancelled",
  };
  const scoreStatuses = ["ht", "et_ht", "ft", "awarded"];
  return {
    title: titles[match.status] || "Match update",
    body: (previousStatus === "joined" || scoreStatuses.includes(match.status)) ? `${homeName} ${score} ${awayName}` : `${homeName} vs ${awayName}`,
    url,
    tag: `match-${matchId}-status-${match.status}-${previousStatus || "initial"}-${Number(match.home_score) || 0}-${Number(match.away_score) || 0}`,
  };
}

export async function sendMatchNotification(admin, match, message, includeTeams = true) {
  const teamIds = [match.home_id, match.away_id].filter(Boolean);
  const [{ data: matchLinks, error: matchError }, { data: teamLinks, error: teamError }] = await Promise.all([
    admin.from("match_push_subscriptions").select("push_subscription_id").eq("match_id", match.id),
    includeTeams && teamIds.length
      ? admin.from("team_push_subscriptions").select("push_subscription_id").in("team_id", teamIds)
      : Promise.resolve({ data: [] }),
  ]);
  if (matchError) throw matchError;
  if (teamError && !["42P01", "PGRST205"].includes(teamError.code)) throw teamError;
  const ids = [...new Set([...(matchLinks || []), ...(teamLinks || [])].map((link) => link.push_subscription_id))];
  if (!ids.length || !message) return { linked: ids.length, sent: 0, failed: 0 };
  const { data: subscriptions, error: subscriptionError } = await admin
    .from("push_subscriptions")
    .select("id,endpoint,p256dh,auth")
    .in("id", ids);
  if (subscriptionError) throw subscriptionError;

  let sent = 0;
  let failed = 0;
  const expired = [];
  const errors = [];
  await Promise.all((subscriptions || []).map(async (subscription) => {
    try {
      await sendWebPush(subscription, message);
      sent += 1;
    } catch (error) {
      failed += 1;
      errors.push(error?.body || error?.message || "Push delivery failed.");
      if ([404, 410].includes(error?.statusCode)) expired.push(subscription.id);
    }
  }));
  if (expired.length) await admin.from("push_subscriptions").delete().in("id", expired);
  return { linked: ids.length, sent, failed, deliveryError: errors[0] || null };
}
