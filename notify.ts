/**
 * Notification delivery. In-app notifications are rows in `notifications`.
 * External channels are only used if configured AND enabled by the user.
 */
import type { AlertEvent } from "./core/alerts";

export interface DeliveryResult {
  channel: string;
  ok: boolean;
  skipped?: string;
  error?: string;
}

export async function sendEmail(to: string, subject: string, text: string): Promise<DeliveryResult> {
  const key = process.env.RESEND_API_KEY;
  if (!key) return { channel: "email", ok: false, skipped: "RESEND_API_KEY not set" };
  const res = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
    body: JSON.stringify({ from: process.env.EMAIL_FROM ?? "alerts@example.com", to, subject: subject.slice(0, 200), text }),
  });
  return res.ok ? { channel: "email", ok: true } : { channel: "email", ok: false, error: `HTTP ${res.status}` };
}

export async function sendSms(to: string, body: string): Promise<DeliveryResult> {
  const sid = process.env.TWILIO_ACCOUNT_SID;
  const token = process.env.TWILIO_AUTH_TOKEN;
  const from = process.env.TWILIO_FROM_NUMBER;
  if (!sid || !token || !from) return { channel: "sms", ok: false, skipped: "Twilio not configured" };
  if (!/^\+[1-9]\d{7,14}$/.test(to)) return { channel: "sms", ok: false, error: "Invalid E.164 phone number" };
  const res = await fetch(`https://api.twilio.com/2010-04-01/Accounts/${sid}/Messages.json`, {
    method: "POST",
    headers: { Authorization: `Basic ${Buffer.from(`${sid}:${token}`).toString("base64")}`, "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ To: to, From: from, Body: body.slice(0, 320) }),
  });
  return res.ok ? { channel: "sms", ok: true } : { channel: "sms", ok: false, error: `HTTP ${res.status}` };
}

export async function sendPush(subscription: { endpoint: string; keys: { p256dh: string; auth: string } }, payload: { title: string; body: string; url?: string }): Promise<DeliveryResult> {
  if (!process.env.VAPID_PRIVATE_KEY || !process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY) return { channel: "push", ok: false, skipped: "VAPID keys not set" };
  try {
    const wp = (await import("web-push")) as unknown as { default: { setVapidDetails(s: string, pub: string, priv: string): void; sendNotification(sub: object, p: string): Promise<unknown> } };
    wp.default.setVapidDetails(`mailto:${process.env.EMAIL_FROM ?? "admin@example.com"}`, process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY, process.env.VAPID_PRIVATE_KEY);
    await wp.default.sendNotification(subscription, JSON.stringify(payload));
    return { channel: "push", ok: true };
  } catch (e) {
    return { channel: "push", ok: false, error: (e as Error).message };
  }
}

export async function deliver(event: AlertEvent, contact: { email?: string; phone?: string; pushSubs?: { endpoint: string; keys: { p256dh: string; auth: string } }[] }): Promise<DeliveryResult[]> {
  const results: DeliveryResult[] = [{ channel: "in_app", ok: true }];
  const url = `${process.env.NEXT_PUBLIC_APP_URL ?? ""}/deals/${event.listingId}`;
  if (event.channels.includes("email") && contact.email) results.push(await sendEmail(contact.email, event.title, `${event.body}\n\n${url}\n\nEstimates are not guarantees. Manage alerts in FlipRadar settings.`));
  if (event.channels.includes("sms") && contact.phone) results.push(await sendSms(contact.phone, `${event.title} — ${url}`));
  if (event.channels.includes("push")) for (const s of contact.pushSubs ?? []) results.push(await sendPush(s, { title: event.title, body: event.body, url }));
  return results;
}
