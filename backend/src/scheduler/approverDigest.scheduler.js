/**
 * Approver email digest (2026-12-02).
 *
 * Department approvers' "on your desk" emails are queued (see
 * workflowEmail.service) and sent here as one summary per person at 08:00 and
 * 14:00 Harare time (UTC+2, no daylight saving). The server clock is UTC.
 *
 * Checks every 5 minutes and runs a slot once, inside the 30 minutes after it
 * starts. If the server is down for the whole window, the queued items simply
 * go out with the next slot. Already-sent items are marked, so a restart
 * inside the window cannot send them twice.
 *
 * Set APPROVER_DIGEST=off to disable (approvers then get one email per request).
 */

const workflowEmail = require('../services/workflowEmail.service');
const { logger } = require('../config/database');

const CHECK_MS = 5 * 60 * 1000;
const WINDOW_MINUTES = 30;
const HARARE_OFFSET_HOURS = 2;
const SLOTS = [
  { hour: 8, label: 'morning' },
  { hour: 14, label: 'afternoon' }
];

let timerHandle = null;
let lastSlotKey = null;
let running = false;

async function tick(now = new Date()) {
  if (running) return null;
  const local = new Date(now.getTime() + HARARE_OFFSET_HOURS * 3600 * 1000);
  const minutesOfDay = local.getUTCHours() * 60 + local.getUTCMinutes();
  const slot = SLOTS.find((s) => minutesOfDay >= s.hour * 60 && minutesOfDay < s.hour * 60 + WINDOW_MINUTES);
  if (!slot) return null;
  const key = `${local.toISOString().slice(0, 10)}-${slot.hour}`;
  if (key === lastSlotKey) return null;
  lastSlotKey = key;
  running = true;
  try {
    const result = await workflowEmail.sendApproverDigests(slot.label);
    logger.info('Approver digest sent', { slot: key, ...result });
    return result;
  } catch (err) {
    logger.error('Approver digest failed', { slot: key, message: err.message, stack: err.stack });
    return null;
  } finally {
    running = false;
  }
}

function start() {
  if (String(process.env.APPROVER_DIGEST || 'on').toLowerCase() === 'off') return;
  if (timerHandle) return;
  setImmediate(tick);
  timerHandle = setInterval(tick, CHECK_MS);
  timerHandle.unref?.();
  logger.info('Approver email digest started (08:00 and 14:00 Harare)');
}

module.exports = { start, tick };
