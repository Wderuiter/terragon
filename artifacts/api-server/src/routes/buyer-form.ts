import { Router, type IRouter, type Request, type Response } from "express";
import { terragonLogoDataUri as TERRAGON_LOGO_DATA_URI } from "@workspace/brand-assets";

const router: IRouter = Router();

router.get("/webhooks/buyer/:buyerHash", (_req: Request, res: Response) => {
  const buyerHash = _req.params.buyerHash;

  res.setHeader("Content-Type", "text/html");
  res.send(`<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>Child Registration</title>
  <link rel="preconnect" href="https://fonts.googleapis.com">
  <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
  <link href="https://fonts.googleapis.com/css2?family=Open+Sans:wght@300;400;600;700&family=Roboto:wght@300;400;500;700&display=swap" rel="stylesheet">
  <style>
    :root {
      --tg-green: #049C84; --tg-green-dark: #037766;
      --tg-blue: #31b3e8; --tg-purple: #535CA3; --tg-red: #e42019;
      --tg-bg: #eeeeee; --tg-surface: #ffffff; --tg-surface-alt: #f7f7f7;
      --tg-border: #e1e1e1; --tg-border-strong: #c8c8c8;
      --tg-text: #666; --tg-text-strong: #333; --tg-heading: #1a1a1a; --tg-muted: #999;
    }
    * { margin: 0; padding: 0; box-sizing: border-box; }
    body { font-family: 'Roboto', -apple-system, BlinkMacSystemFont, sans-serif; background: var(--tg-bg); color: var(--tg-text); padding: 28px; font-size: 16px; line-height: 1.6; }
    h1 { font-family: 'Open Sans', sans-serif; color: var(--tg-heading); margin-bottom: 6px; font-size: 26px; font-weight: 300; letter-spacing: 0.1em; line-height: 1.4; }
    .subtitle { color: var(--tg-text); margin-bottom: 24px; font-size: 14px; }
    .nav { display: flex; gap: 8px; margin-bottom: 24px; }
    .nav a { color: var(--tg-text-strong); text-decoration: none; font-family: 'Open Sans', sans-serif; font-size: 11px; padding: 8px 16px; border: 1px solid var(--tg-border); border-radius: 4px; background: var(--tg-surface); text-transform: uppercase; letter-spacing: 0.1em; font-weight: 600; transition: all 0.15s; }
    .nav a:hover { border-color: var(--tg-green); color: var(--tg-green); }

    .section-label { font-family: 'Open Sans', sans-serif; font-size: 11px; text-transform: uppercase; letter-spacing: 0.15em; color: var(--tg-muted); font-weight: 600; margin-bottom: 14px; }

    .category-label { display: inline-block; font-family: 'Open Sans', sans-serif; font-size: 10px; font-weight: 600; text-transform: uppercase; letter-spacing: 0.1em; padding: 2px 7px; border-radius: 3px; margin-right: 8px; }
    .cat-week { background: rgba(83, 92, 163, 0.12); color: var(--tg-purple); }
    .cat-day { background: rgba(49, 179, 232, 0.15); color: #1f7ea7; }
    .cat-transport { background: rgba(4, 156, 132, 0.12); color: var(--tg-green-dark); }

    .event-card { background: var(--tg-surface-alt); border: 1px solid var(--tg-border); border-radius: 6px; margin-bottom: 12px; overflow: hidden; transition: border-color 0.2s; }
    .event-card:hover { border-color: var(--tg-border-strong); }
    .event-card.open { border-color: var(--tg-green); background: var(--tg-surface); }
    .event-card-header { display: flex; align-items: center; gap: 14px; padding: 16px 20px; cursor: pointer; }
    .event-card-header .arrow { color: var(--tg-muted); font-size: 12px; transition: transform 0.2s; flex-shrink: 0; }
    .event-card.open .event-card-header .arrow { transform: rotate(90deg); color: var(--tg-green); }
    .event-card-title-wrap { flex: 1; min-width: 0; }
    .event-card-title { font-family: 'Open Sans', sans-serif; font-size: 16px; font-weight: 600; color: var(--tg-heading); letter-spacing: 0.02em; line-height: 1.3; }
    .event-card-summary { font-size: 12px; color: var(--tg-muted); margin-top: 3px; }
    .event-card-status { flex-shrink: 0; }
    .event-badge { display: inline-block; font-family: 'Open Sans', sans-serif; font-size: 11px; font-weight: 600; padding: 5px 14px; border-radius: 20px; white-space: nowrap; text-transform: uppercase; letter-spacing: 0.08em; }
    .event-badge-complete { background: rgba(4,156,132,0.1); color: var(--tg-green-dark); border: 1px solid rgba(4,156,132,0.3); }
    .event-badge-partial { background: rgba(228,32,25,0.08); color: var(--tg-red); border: 1px solid rgba(228,32,25,0.25); }
    .event-card-body { padding: 4px 20px 18px; border-top: 1px solid var(--tg-border); padding-top: 16px; }
    .event-empty-msg { font-size: 13px; color: var(--tg-muted); padding: 8px 0; }
    @media (max-width: 600px) { .event-card-header { flex-wrap: wrap; } .event-card-status { width: 100%; padding-left: 26px; } }

    .child-card { background: var(--tg-surface-alt); border: 1px solid var(--tg-border); border-radius: 6px; margin-bottom: 12px; overflow: hidden; cursor: pointer; transition: border-color 0.2s; }
    .child-card:hover { border-color: var(--tg-border-strong); }
    .child-card.open { cursor: default; border-color: var(--tg-green); background: var(--tg-surface); }
    .child-card-header { display: flex; align-items: center; gap: 12px; padding: 14px 20px; }
    .child-card-header .arrow { color: var(--tg-muted); font-size: 12px; transition: transform 0.2s; }
    .child-card.open .child-card-header .arrow { transform: rotate(90deg); color: var(--tg-green); }
    .child-card-title { font-family: 'Open Sans', sans-serif; font-size: 15px; font-weight: 600; color: var(--tg-heading); }
    .child-card-title .ticket-num { color: var(--tg-muted); font-size: 12px; font-weight: 400; font-family: monospace; }
    .child-card-header-right { margin-left: auto; text-align: right; }
    .child-card-status { font-size: 13px; margin-bottom: 2px; }
    .child-card-status .filled { color: var(--tg-green-dark); font-weight: 500; }
    .child-card-status .empty { color: var(--tg-red); font-weight: 500; }
    .child-card-transport-badge { font-family: 'Open Sans', sans-serif; font-size: 10px; padding: 3px 9px; border-radius: 3px; background: rgba(4,156,132,0.12); color: var(--tg-green-dark); text-transform: uppercase; letter-spacing: 0.1em; font-weight: 600; }

    .child-card-missing { background: rgba(228,32,25,0.08); color: var(--tg-red); font-size: 13px; font-weight: 500; padding: 10px 20px; border-top: 1px solid rgba(228,32,25,0.15); }
    .child-card.open .child-card-missing { display: none; }

    .child-card-details { padding: 0 20px 14px; display: grid; grid-template-columns: repeat(auto-fit, minmax(180px, 1fr)); gap: 4px 20px; }
    .child-card.open .child-card-details { display: none; }
    .detail-item { font-size: 13px; display: flex; gap: 6px; }
    .detail-label { color: var(--tg-muted); min-width: 100px; }
    .detail-value { color: var(--tg-text-strong); }
    .detail-value.empty-val { color: var(--tg-border-strong); }

    .child-card-body { display: none; padding: 0 20px 18px; border-top: 1px solid var(--tg-border); }
    .child-card.open .child-card-body { display: block; padding-top: 18px; }

    .form-grid { display: grid; grid-template-columns: 1fr 1fr; gap: 12px 20px; }
    .form-group { display: flex; flex-direction: column; gap: 4px; }
    .form-group.full { grid-column: 1 / -1; }
    .form-group label { font-family: 'Open Sans', sans-serif; font-size: 11px; color: var(--tg-muted); text-transform: uppercase; letter-spacing: 0.15em; font-weight: 600; }
    .form-group label .req { color: var(--tg-red); }
    .form-group input, .form-group textarea, .form-group select { background: var(--tg-surface); border: 1px solid var(--tg-border-strong); border-radius: 4px; padding: 9px 12px; color: var(--tg-text-strong); font-size: 14px; font-family: 'Roboto', sans-serif; }
    .form-group input:focus, .form-group textarea:focus, .form-group select:focus { outline: none; border-color: var(--tg-green); box-shadow: 0 0 0 2px rgba(4,156,132,0.15); }
    .form-group textarea { resize: vertical; min-height: 60px; }

    .btn { border: none; padding: 10px 22px; border-radius: 4px; cursor: pointer; font-family: 'Open Sans', sans-serif; font-size: 12px; font-weight: 600; text-transform: uppercase; letter-spacing: 0.1em; }
    .btn-save { background: var(--tg-green); color: white; margin-top: 16px; }
    .btn-save:hover { background: var(--tg-green-dark); }

    .status-msg { font-size: 13px; margin-top: 8px; margin-left: 10px; padding: 6px 12px; border-radius: 4px; display: inline-block; }
    .status-ok { background: rgba(4,156,132,0.1); color: var(--tg-green-dark); }
    .status-err { background: rgba(228,32,25,0.08); color: var(--tg-red); }

    .survey-saved { font-size: 12px; color: var(--tg-green-dark); display: none; margin-left: 8px; font-weight: 500; }

    .questions-section { }
    .q-item { padding: 6px 0; }
    .q-label { font-family: 'Open Sans', sans-serif; font-size: 15px; font-weight: 600; color: var(--tg-heading); margin-bottom: 8px; }
    .q-text { font-size: 14px; color: var(--tg-text-strong); line-height: 1.6; margin-bottom: 12px; }
    .q-controls { display: flex; gap: 10px; align-items: center; flex-wrap: wrap; }
    .q-controls select, .q-controls input { background: var(--tg-surface); border: 1px solid var(--tg-border-strong); border-radius: 4px; padding: 9px 12px; color: var(--tg-text-strong); font-size: 14px; font-family: 'Roboto', sans-serif; }
    .q-controls select:focus, .q-controls input:focus { outline: none; border-color: var(--tg-green); box-shadow: 0 0 0 2px rgba(4,156,132,0.15); }
    .q-controls select { min-width: 220px; }
    .q-controls input { flex: 1; min-width: 180px; }
    .q-status { display: flex; align-items: center; gap: 8px; font-size: 14px; font-weight: 500; }
    .q-accepted { color: var(--tg-green-dark); }
    .q-declined { color: var(--tg-muted); }
    .q-divider { border-top: 1px solid var(--tg-border); margin: 16px 0; }

    .btn-accept { background: var(--tg-green); color: white; border: none; padding: 10px 22px; border-radius: 4px; cursor: pointer; font-family: 'Open Sans', sans-serif; font-size: 12px; font-weight: 600; text-transform: uppercase; letter-spacing: 0.1em; }
    .btn-accept:hover { background: var(--tg-green-dark); }
    .btn-subscribe { background: var(--tg-green); color: white; border: none; padding: 10px 22px; border-radius: 4px; cursor: pointer; font-family: 'Open Sans', sans-serif; font-size: 12px; font-weight: 600; text-transform: uppercase; letter-spacing: 0.1em; }
    .btn-subscribe:hover { background: var(--tg-green-dark); }
    .btn-decline { background: transparent; color: var(--tg-text); border: 1px solid var(--tg-border-strong); padding: 10px 22px; border-radius: 4px; cursor: pointer; font-family: 'Open Sans', sans-serif; font-size: 12px; font-weight: 600; text-transform: uppercase; letter-spacing: 0.1em; }
    .btn-decline:hover { background: var(--tg-surface-alt); border-color: var(--tg-text); }
    .btn-change { background: transparent; color: var(--tg-green); border: none; cursor: pointer; font-size: 13px; text-decoration: underline; margin-left: 8px; font-family: inherit; }

    .loading { text-align: center; padding: 40px; color: var(--tg-muted); background: var(--tg-surface); border: 1px solid var(--tg-border); border-radius: 6px; }

    .buyer-info { background: var(--tg-surface); border: 1px solid var(--tg-border); border-left: 4px solid var(--tg-green); border-radius: 6px; padding: 18px 22px; margin-bottom: 20px; }
    .buyer-header { display: flex; justify-content: space-between; align-items: flex-start; gap: 16px; }
    .buyer-info-name { font-family: 'Open Sans', sans-serif; font-size: 18px; font-weight: 600; color: var(--tg-heading); margin-bottom: 6px; letter-spacing: 0.03em; }
    .buyer-info-email { font-size: 13px; color: var(--tg-text); margin-bottom: 14px; }
    .buyer-info-email a { color: var(--tg-green); text-decoration: none; }
    .buyer-info-email a:hover { text-decoration: underline; }

    .booking-status { flex-shrink: 0; display: flex; align-items: flex-start; gap: 16px; }
    .booking-badge { display: inline-block; font-family: 'Open Sans', sans-serif; font-size: 11px; font-weight: 600; padding: 6px 16px; border-radius: 20px; white-space: nowrap; text-transform: uppercase; letter-spacing: 0.1em; }
    .booking-badge.confirmed { background: rgba(4,156,132,0.1); color: var(--tg-green-dark); border: 1px solid rgba(4,156,132,0.3); }
    .booking-badge.not-confirmed { background: rgba(228,32,25,0.08); color: var(--tg-red); border: 1px solid rgba(228,32,25,0.25); }
    .checklist { list-style: none; padding: 0; display: grid; grid-template-columns: 1fr 1fr 1fr; gap: 2px 18px; }
    .checklist li { font-size: 12px; display: flex; align-items: center; gap: 6px; padding: 2px 0; white-space: nowrap; }
    .check-ok { color: var(--tg-green-dark); }
    .check-missing { color: var(--tg-red); }

    .tickets-overview { padding-top: 12px; margin-top: 4px; }
    .tickets-overview-title { font-family: 'Open Sans', sans-serif; font-size: 10px; text-transform: uppercase; letter-spacing: 0.15em; font-weight: 600; color: var(--tg-muted); margin-bottom: 8px; }

    .content-section { background: var(--tg-surface); border: 1px solid var(--tg-border); border-radius: 6px; padding: 22px; margin-bottom: 20px; }
    .tickets-columns { display: grid; grid-template-columns: 1fr 1fr; gap: 12px; }
    .tickets-col-title { font-family: 'Open Sans', sans-serif; font-size: 10px; text-transform: uppercase; letter-spacing: 0.15em; font-weight: 600; color: var(--tg-muted); margin-bottom: 6px; }
    .ticket-item { font-size: 13px; color: var(--tg-text-strong); padding: 6px 0; display: flex; gap: 8px; align-items: center; }
    .ticket-item .ticket-id { color: var(--tg-muted); font-size: 12px; font-family: monospace; }
    .ticket-item .tick-used { color: var(--tg-green-dark); font-size: 12px; margin-left: auto; font-weight: 500; }
    .ticket-item .tick-unused { color: var(--tg-red); font-size: 12px; margin-left: auto; font-weight: 500; }

    .brand-header { display: flex; align-items: center; gap: 14px; padding: 14px 28px; background: var(--tg-surface); border-bottom: 1px solid var(--tg-border); margin: -28px -28px 24px; }
    .brand-logo { width: 40px; height: 40px; flex-shrink: 0; display: block; }
    .brand-text { display: flex; flex-direction: column; min-width: 0; }
    .brand-name { font-family: 'Open Sans', sans-serif; font-size: 14px; font-weight: 700; letter-spacing: 0.18em; color: var(--tg-heading); text-transform: uppercase; line-height: 1.2; }
    .brand-tagline { font-size: 12px; color: var(--tg-text); font-style: italic; line-height: 1.3; margin-top: 2px; }
    @media (max-width: 600px) { .brand-header { padding: 12px 16px; gap: 10px; margin: -28px -28px 20px; } .brand-tagline { display: none; } .brand-logo { width: 34px; height: 34px; } }
  </style>
</head>
<body>
  ${TERRAGON_LOGO_DATA_URI ? `<header class="brand-header">
    <img src="${TERRAGON_LOGO_DATA_URI}" alt="Terragon Nature Lab" class="brand-logo">
    <div class="brand-text">
      <div class="brand-name">Terragon Nature Lab</div>
      <div class="brand-tagline">Regenerative thinking for the next generation</div>
    </div>
  </header>` : ""}

  <h1>Child Registration Form</h1>

  <div class="nav">
    <a id="backLink" href="/">&larr; Back to overview</a>
  </div>
  <script>
    (function() {
      var params = new URLSearchParams(window.location.search);
      var back = params.get('back');
      if (back) document.getElementById('backLink').href = back;
    })();
  </script>

  <div id="content"><div class="loading">Loading ticket data...</div></div>

  <script>
    const BUYER_HASH = ${JSON.stringify(buyerHash)};
    let BUYER_EMAIL = null;
    let allTickets = [];
    let dayWeekTickets = [];
    let transportTickets = [];
    // Grouped event view: [{ eventId, eventName, dayWeekTickets: [...], transportTickets: [...] }]
    let eventGroups = [];
    // Group representing tickets with no matching event (NULL event_id or orphan)
    let unassignedGroup = null;
    let savedChildren = {};
    // Per-child manual override of the open/closed state.
    // If a child isn't in this map, it defaults to: open when its data is
    // NOT yet filled in, collapsed once it IS filled in.
    let childManualState = {};
    // Per-event manual override of the open/closed state.
    // If an event isn't in this map, it defaults to: open when its booking
    // is NOT yet complete, collapsed when it IS complete.
    let eventManualState = {};
    let buyerInfo = {};
    let surveyData = { heardAboutUs: '', heardAboutUsOther: '', emailConsent: false, newsletterConsent: null, termsAccepted: false, infoConfirmed: false };

    function allGroups() {
      const out = eventGroups.slice();
      if (unassignedGroup) out.push(unassignedGroup);
      return out;
    }

    function ticketsToGroup(group, ticket) {
      const cat = getCategory(ticket.ticket_name);
      if (cat === 'week' || cat === 'day') group.dayWeekTickets.push(ticket);
      else if (cat === 'transport') group.transportTickets.push(ticket);
      else group.otherTickets.push(ticket); // 'other' shown in purchased-tickets summary, not as child cards
    }

    function getEventStatus(group) {
      if (group.dayWeekTickets.length === 0 && group.transportTickets.length === 0) {
        return { label: 'No tickets', complete: false, kind: 'empty' };
      }
      if (group.dayWeekTickets.length === 0) {
        return { label: 'Transport only — no child info needed', complete: true, kind: 'transport-only' };
      }
      const total = group.dayWeekTickets.length;
      const filled = group.dayWeekTickets.filter(t => isChildComplete(savedChildren[String(t.ticket_id)])).length;
      // Transport tickets in this group must all be assigned to a child in this group
      const groupChildIds = new Set(group.dayWeekTickets.map(t => String(t.ticket_id)));
      const transportAllAssigned = group.transportTickets.every(tt => {
        const ttId = String(tt.ticket_id);
        return Object.entries(savedChildren).some(([childTicketId, child]) => {
          return groupChildIds.has(childTicketId) && String(child.transportTicketId || '') === ttId;
        });
      });
      const complete = filled === total && transportAllAssigned;
      if (complete) return { label: 'Booking complete', complete: true, kind: 'complete' };
      return { label: filled + ' of ' + total + ' children registered', complete: false, kind: 'partial' };
    }

    function esc(str) {
      if (str == null) return '';
      return String(str).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;');
    }

    function getCategory(name) {
      if (!name) return 'other';
      const lower = name.toLowerCase();
      if (lower.startsWith('week')) return 'week';
      if (lower.startsWith('day')) return 'day';
      if (lower.startsWith('transport')) return 'transport';
      return 'other';
    }

    function catLabel(name) {
      const cat = getCategory(name);
      const labels = { week: 'Week', day: 'Day', transport: 'Transport' };
      if (!labels[cat]) return '';
      return '<span class="category-label cat-' + cat + '">' + labels[cat] + '</span>';
    }

    function getAssignedTransportIds() {
      const assigned = {};
      dayWeekTickets.forEach(ticket => {
        const tid = String(ticket.ticket_id);
        const child = savedChildren[tid];
        if (child && child.transportTicketId) {
          assigned[child.transportTicketId] = tid;
        }
      });
      return assigned;
    }

    function isChildComplete(child) {
      if (!child) return false;
      return !!(child.name && child.age && child.school && child.languages && child.emergencyPhone);
    }

    function childStatus(child) {
      if (!child || !child.name) {
        return '<span class="empty">Not filled in</span>';
      }
      return '<span class="filled">' + esc(child.name) + (child.age ? ', ' + esc(child.age) : '') + '</span>';
    }

    function transportBadge(child) {
      if (!child || !child.transportTicketId) return '';
      const t = transportTickets.find(t => String(t.ticket_id) === String(child.transportTicketId));
      const label = t ? t.ticket_name : child.transportTicketId;
      return '<span class="child-card-transport-badge">' + esc(label) + '</span>';
    }

    function detailVal(val) {
      if (!val) return '<span class="detail-value empty-val">-</span>';
      return '<span class="detail-value">' + esc(val) + '</span>';
    }

    function getTransportAssignedTo() {
      const map = {};
      Object.values(savedChildren).forEach(c => {
        if (c.transportTicketId) map[c.transportTicketId] = true;
      });
      return map;
    }

    function getBookingChecklist() {
      const allChildrenFilled = dayWeekTickets.length > 0 && dayWeekTickets.every(t => isChildComplete(savedChildren[String(t.ticket_id)]));
      const heardAnswered = !!surveyData.heardAboutUs;
      const emailOk = !!surveyData.emailConsent;
      const newsletterAnswered = surveyData.newsletterConsent !== null;
      const termsOk = !!surveyData.termsAccepted;
      const infoOk = !!surveyData.infoConfirmed;
      const allDone = allChildrenFilled && heardAnswered && emailOk && newsletterAnswered && termsOk && infoOk;
      return { allChildrenFilled, heardAnswered, emailOk, newsletterAnswered, termsOk, infoOk, allDone };
    }

    function checkItem(ok, label) {
      if (ok) return '<li class="check-ok">&#10003; ' + label + '</li>';
      return '<li class="check-missing">&#10007; ' + label + '</li>';
    }

    function buildBuyerInfo() {
      const cl = getBookingChecklist();

      const badgeClass = cl.allDone ? 'confirmed' : 'not-confirmed';
      const badgeText = cl.allDone ? 'Booking complete' : 'Booking not complete';

      // Per-ticket assignment lives in the per-event headers/badges below;
      // the top-level Purchased Tickets section was removed to avoid duplication.
      return '<div class="buyer-info">' +
        '<div class="buyer-header">' +
        '<div>' +
        '<div class="buyer-info-name">' + esc(buyerInfo.name || '-') + '</div>' +
        '<div class="buyer-info-email"><a href="mailto:' + esc(buyerInfo.email) + '">' + esc(buyerInfo.email) + '</a></div>' +
        '</div>' +
        '<div class="booking-status">' +
        '<div class="booking-badge ' + badgeClass + '">' + badgeText + '</div>' +
        '<ul class="checklist">' +
        checkItem(cl.allChildrenFilled, 'All children filled in') +
        checkItem(cl.heardAnswered, 'Survey answered') +
        checkItem(cl.emailOk, 'Email consent') +
        checkItem(cl.newsletterAnswered, 'Newsletter choice') +
        checkItem(cl.termsOk, 'Terms accepted') +
        checkItem(cl.infoOk, 'Info confirmed') +
        '</ul>' +
        '</div>' +
        '</div>' +
        '</div>';
    }

    function buildCollapsedDetails(child) {
      if (!child || !child.name) return '';
      let html = '<div class="child-card-details">';
      html += '<div class="detail-item"><span class="detail-label">School</span>' + detailVal(child.school) + '</div>';
      html += '<div class="detail-item"><span class="detail-label">Languages</span>' + detailVal(child.languages) + '</div>';
      html += '<div class="detail-item"><span class="detail-label">Phone</span>' + detailVal(child.emergencyPhone) + '</div>';
      html += '<div class="detail-item"><span class="detail-label">Medical</span>' + detailVal(child.medical) + '</div>';
      if (child.additionalInfo) {
        html += '<div class="detail-item"><span class="detail-label">Additional</span>' + detailVal(child.additionalInfo) + '</div>';
      }
      html += '</div>';
      return html;
    }

    function checkSvg() {
      return '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" width="18" height="18" style="flex-shrink:0;"><path d="M22 11.08V12a10 10 0 1 1-5.93-9.14"/><polyline points="22 4 12 14.01 9 11.01"/></svg>';
    }

    function buildQuestionsSection() {
      let html = '<div class="content-section questions-section">';
      html += '<div class="section-label" style="margin-bottom:16px;">Questions &amp; Agreements</div>';

      html += '<div class="q-item">';
      html += '<div class="q-label">How did you hear about us?</div>';
      const options = ['', 'Internet search', 'Instagram', 'Facebook', 'Word of mouth', 'Other'];
      const labels = ['— Please select —', 'Internet search', 'Instagram', 'Facebook', 'Word of mouth', 'Other'];
      let opts = '';
      for (let i = 0; i < options.length; i++) {
        const sel = surveyData.heardAboutUs === options[i] ? ' selected' : '';
        opts += '<option value="' + esc(options[i]) + '"' + sel + '>' + esc(labels[i]) + '</option>';
      }
      html += '<div class="q-controls"><select id="survey-heard" onchange="onSurveyChange()">' + opts + '</select>';
      if (surveyData.heardAboutUs === 'Other') {
        html += '<input type="text" id="survey-other" placeholder="Please specify" value="' + esc(surveyData.heardAboutUsOther || '') + '" onblur="saveSurvey()" style="margin-left:8px;">';
      }
      html += '<span class="survey-saved" id="survey-saved-msg">Saved</span></div>';
      html += '</div>';

      html += '<div class="q-divider"></div>';

      html += '<div class="q-item">';
      html += '<div class="q-text">Terragon will send emails necessary for the organization and safe participation of this camp, including confirmation, preparation information, schedule updates, and follow-up communication related to this camp. I agree to receiving these emails.</div>';
      if (surveyData.emailConsent) {
        html += '<div class="q-status q-accepted">' + checkSvg() + ' Accepted</div>';
      } else {
        html += '<button class="btn-accept" onclick="acceptConsent()">Accept</button>';
      }
      html += '</div>';

      html += '<div class="q-divider"></div>';

      html += '<div class="q-item">';
      html += '<div class="q-text">We would like to send up to 4 emails per year about other Terragon Nature Lab events. You can unsubscribe at any time.</div>';
      if (surveyData.newsletterConsent === null) {
        html += '<div class="q-controls"><button class="btn-subscribe" onclick="setNewsletter(true)">Subscribe</button><button class="btn-decline" onclick="setNewsletter(false)">Decline</button></div>';
      } else if (surveyData.newsletterConsent === true) {
        html += '<div class="q-status q-accepted">' + checkSvg() + ' Subscribed <button class="btn-change" onclick="setNewsletter(null)">Change</button></div>';
      } else {
        html += '<div class="q-status q-declined">Declined <button class="btn-change" onclick="setNewsletter(null)">Change</button></div>';
      }
      html += '</div>';

      html += '<div class="q-divider"></div>';

      html += '<div class="q-item">';
      html += '<div class="q-text">Terms &amp; Conditions apply and are described at <a href="http://terragon.nl/kids-nature-camp-terms-conditions/" target="_blank" style="color:var(--tg-green);">terragon.nl/kids-nature-camp-terms-conditions/</a> (Includes cancellation policy, permissions &amp; waiver, and privacy policy). I agree to these terms.</div>';
      if (surveyData.termsAccepted) {
        html += '<div class="q-status q-accepted">' + checkSvg() + ' Accepted</div>';
      } else {
        html += '<button class="btn-accept" onclick="acceptTerms()">Accept</button>';
      }
      html += '</div>';

      html += '<div class="q-divider"></div>';

      html += '<div class="q-item">';
      html += '<div class="q-text">I confirm all information provided is complete and accurate.</div>';
      if (surveyData.infoConfirmed) {
        html += '<div class="q-status q-accepted">' + checkSvg() + ' Confirmed</div>';
      } else {
        var cl = getBookingChecklist();
        var canConfirm = cl.allChildrenFilled && cl.heardAnswered && cl.emailOk && cl.newsletterAnswered && cl.termsOk;
        if (canConfirm) {
          html += '<button class="btn-accept" onclick="confirmInfo()">Accept</button>';
        } else {
          html += '<button class="btn-accept" disabled style="opacity:0.4;cursor:not-allowed;" title="Complete all child data and questions above first">Accept</button>';
        }
      }
      html += '</div>';

      html += '</div>';
      return html;
    }

    function buildChildCard(ticket, group) {
      const tid = String(ticket.ticket_id);
      const child = savedChildren[tid] || {};
      const isOpen = isChildOpen(tid, child);

      // Per-event transport assignment map (scoped to this group's children)
      const assigned = {};
      group.dayWeekTickets.forEach(dwt => {
        const dwId = String(dwt.ticket_id);
        const c = savedChildren[dwId];
        if (c && c.transportTicketId) {
          assigned[c.transportTicketId] = dwId;
        }
      });

      let html = '<div class="child-card' + (isOpen ? ' open' : '') + '" data-ticket-id="' + esc(tid) + '">';

      html += '<div class="child-card-header" onclick="toggleCard(\\'' + esc(tid) + '\\')">' +
        '<span class="arrow">&#9654;</span>' +
        '<span class="child-card-title">' + catLabel(ticket.ticket_name) + esc(ticket.ticket_name) + ' <span class="ticket-num">#' + esc(tid) + '</span></span>' +
        '<span class="child-card-header-right">' +
        '<span class="child-card-status">' + childStatus(child) + '</span> ' +
        transportBadge(child) +
        '</span>' +
        '</div>';

      if (!isChildComplete(child)) {
        html += '<div class="child-card-missing">Child data not present</div>';
      }

      html += buildCollapsedDetails(child);

      if (isOpen) {
        const currentTransport = child.transportTicketId || '';

        let transportOptions = '<option value="">— No transport —</option>';
        // Transport options scoped to THIS event's transport tickets only
        group.transportTickets.forEach(t => {
          const tId = String(t.ticket_id);
          const isAssignedElsewhere = assigned[tId] && assigned[tId] !== tid;
          if (!isAssignedElsewhere || tId === currentTransport) {
            const selected = tId === currentTransport ? ' selected' : '';
            transportOptions += '<option value="' + esc(tId) + '"' + selected + '>' + esc(t.ticket_name) + ' #' + esc(tId) + '</option>';
          }
        });

        html += '<div class="child-card-body">' +
          '<div class="form-grid">' +
          '<div class="form-group"><label>Name <span class="req">*</span></label><input type="text" id="name-' + esc(tid) + '" value="' + esc(child.name || '') + '" required></div>' +
          '<div class="form-group"><label>Age <span class="req">*</span></label><input type="text" id="age-' + esc(tid) + '" value="' + esc(child.age || '') + '" required></div>' +
          '<div class="form-group"><label>School <span class="req">*</span></label><input type="text" id="school-' + esc(tid) + '" value="' + esc(child.school || '') + '" required></div>' +
          '<div class="form-group"><label>Languages <span class="req">*</span></label><input type="text" id="lang-' + esc(tid) + '" value="' + esc(child.languages || '') + '" required></div>' +
          '<div class="form-group"><label>Emergency Phone <span class="req">*</span></label><input type="text" id="phone-' + esc(tid) + '" value="' + esc(child.emergencyPhone || '') + '" required></div>' +
          '<div class="form-group"><label>Medical</label><input type="text" id="medical-' + esc(tid) + '" value="' + esc(child.medical || '') + '"></div>' +
          '<div class="form-group full"><label>Additional Info</label><textarea id="info-' + esc(tid) + '">' + esc(child.additionalInfo || '') + '</textarea></div>' +
          '<div class="form-group"><label>Transport Ticket</label><select id="transport-' + esc(tid) + '">' + transportOptions + '</select></div>' +
          '</div>' +
          '<button class="btn btn-save" onclick="event.stopPropagation(); saveChild(\\'' + esc(tid) + '\\')">Save</button>' +
          '<span id="status-' + esc(tid) + '"></span>' +
          '</div>';
      }

      html += '</div>';
      return html;
    }

    function isEventOpen(eid, status) {
      if (Object.prototype.hasOwnProperty.call(eventManualState, eid)) {
        return !!eventManualState[eid];
      }
      // Default: open while booking is incomplete, collapsed once it's complete.
      return !status.complete;
    }

    function buildEventRow(group) {
      const eid = group.eventId;
      const status = getEventStatus(group);
      const isOpen = isEventOpen(eid, status);
      const childCount = group.dayWeekTickets.length;
      // Show the actual purchased ticket names in the header (all categories)
      const allEventTickets = group.dayWeekTickets
        .concat(group.transportTickets)
        .concat(group.otherTickets || []);
      const ticketNames = allEventTickets.map(t => t.ticket_name).filter(Boolean);
      let summary = 'No tickets';
      if (ticketNames.length) {
        const counts = {};
        const order = [];
        for (const n of ticketNames) {
          if (!counts[n]) { counts[n] = 0; order.push(n); }
          counts[n]++;
        }
        summary = order.map(n => counts[n] + '\u00d7 ' + n).join(' \u00b7 ');
      }

      const badgeClass = status.complete ? 'event-badge-complete' : 'event-badge-partial';

      let html = '<div class="event-card' + (isOpen ? ' open' : '') + '" data-event-id="' + esc(eid) + '">';
      html += '<div class="event-card-header" onclick="toggleEvent(\\'' + esc(eid) + '\\')">' +
        '<span class="arrow">&#9654;</span>' +
        '<div class="event-card-title-wrap">' +
        '<div class="event-card-title">' + esc(group.eventName || ('Event ' + eid)) + '</div>' +
        '<div class="event-card-summary">' + esc(summary) + '</div>' +
        '</div>' +
        '<span class="event-card-status">' +
        '<span class="event-badge ' + badgeClass + '">' + esc(status.label) + '</span>' +
        '</span>' +
        '</div>';

      if (isOpen) {
        html += '<div class="event-card-body">';
        if (childCount === 0) {
          html += '<div class="event-empty-msg">This event has no child tickets — nothing to register here.</div>';
        } else {
          group.dayWeekTickets.forEach(t => {
            html += buildChildCard(t, group);
          });
        }
        html += '</div>';
      }

      html += '</div>';
      return html;
    }

    function renderAll() {
      let html = '';

      html += buildBuyerInfo();

      const groups = allGroups();
      if (groups.length > 0) {
        html += '<div class="content-section">';
        html += '<div class="section-label">Events (' + groups.length + ')</div>';
        groups.forEach(g => { html += buildEventRow(g); });
        html += '</div>';
      }

      html += buildQuestionsSection();

      document.getElementById('content').innerHTML = html;
    }

    function isChildOpen(tid, child) {
      if (Object.prototype.hasOwnProperty.call(childManualState, tid)) {
        return !!childManualState[tid];
      }
      // Default: open while data isn't filled in, collapsed once it is.
      return !isChildComplete(child);
    }

    function toggleCard(ticketId) {
      const child = savedChildren[ticketId] || {};
      const currentlyOpen = isChildOpen(ticketId, child);
      childManualState[ticketId] = !currentlyOpen;
      renderAll();
    }

    function toggleEvent(eventId) {
      // Find the group so we can compute the current default state
      const groups = allGroups();
      const group = groups.find(g => g.eventId === eventId);
      if (!group) return;
      const status = getEventStatus(group);
      const currentlyOpen = isEventOpen(eventId, status);
      // Persist the opposite of the current state as a manual override
      eventManualState[eventId] = !currentlyOpen;
      renderAll();
    }

    async function onSurveyChange() {
      const sel = document.getElementById('survey-heard');
      surveyData.heardAboutUs = sel.value;
      if (sel.value !== 'Other') {
        surveyData.heardAboutUsOther = '';
        await saveSurvey();
      }
      renderAll();
      if (sel.value === 'Other') {
        const otherInput = document.getElementById('survey-other');
        if (otherInput) otherInput.focus();
      }
    }

    async function setNewsletter(value) {
      if (value === null) {
        surveyData.newsletterConsent = null;
        renderAll();
        return;
      }
      try {
        await fetch('/api/webhooks/buyer-survey/' + BUYER_HASH, {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            heardAboutUs: surveyData.heardAboutUs,
            heardAboutUsOther: surveyData.heardAboutUsOther,
            newsletterConsent: value,
          }),
        });
        surveyData.newsletterConsent = value;
        renderAll();
      } catch(e) {}
    }

    async function confirmInfo() {
      try {
        await fetch('/api/webhooks/buyer-survey/' + BUYER_HASH, {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            heardAboutUs: surveyData.heardAboutUs,
            heardAboutUsOther: surveyData.heardAboutUsOther,
            infoConfirmed: true,
          }),
        });
        surveyData.infoConfirmed = true;
        renderAll();
      } catch(e) {}
    }

    async function acceptTerms() {
      try {
        await fetch('/api/webhooks/buyer-survey/' + BUYER_HASH, {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            heardAboutUs: surveyData.heardAboutUs,
            heardAboutUsOther: surveyData.heardAboutUsOther,
            termsAccepted: true,
          }),
        });
        surveyData.termsAccepted = true;
        renderAll();
      } catch(e) {}
    }

    async function acceptConsent() {
      try {
        await fetch('/api/webhooks/buyer-survey/' + BUYER_HASH, {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            heardAboutUs: surveyData.heardAboutUs,
            heardAboutUsOther: surveyData.heardAboutUsOther,
            emailConsent: true,
          }),
        });
        surveyData.emailConsent = true;
        renderAll();
      } catch(e) {}
    }

    async function saveSurvey() {
      const sel = document.getElementById('survey-heard');
      const otherInput = document.getElementById('survey-other');
      const payload = {
        heardAboutUs: sel ? sel.value : surveyData.heardAboutUs,
        heardAboutUsOther: otherInput ? otherInput.value : surveyData.heardAboutUsOther,
      };
      surveyData.heardAboutUs = payload.heardAboutUs;
      surveyData.heardAboutUsOther = payload.heardAboutUsOther;
      try {
        await fetch('/api/webhooks/buyer-survey/' + BUYER_HASH, {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(payload),
        });
        const msg = document.getElementById('survey-saved-msg');
        if (msg) { msg.style.display = 'block'; setTimeout(() => { msg.style.display = 'none'; }, 2000); }
      } catch(e) {}
    }

    async function loadData() {
      const resolveResp = await fetch('/api/webhooks/resolve-hash/' + BUYER_HASH);
      if (!resolveResp.ok) {
        document.getElementById('content').innerHTML = '<div class="loading" style="color:var(--tg-red);">Buyer not found</div>';
        return;
      }
      const resolveData = await resolveResp.json();
      BUYER_EMAIL = resolveData.email;

      try {
        const surveyResp = await fetch('/api/webhooks/buyer-survey/' + BUYER_HASH);
        if (surveyResp.ok) {
          const sd = await surveyResp.json();
          surveyData = { heardAboutUs: sd.heardAboutUs || '', heardAboutUsOther: sd.heardAboutUsOther || '', emailConsent: !!sd.emailConsent, newsletterConsent: sd.newsletterConsent === true ? true : sd.newsletterConsent === false ? false : null, termsAccepted: !!sd.termsAccepted, infoConfirmed: !!sd.infoConfirmed };
        }
      } catch(e) {}

      // Fetch buyer's tickets grouped by event (server-side join, revoked filtered)
      const ticketsResp = await fetch('/api/webhooks/buyer/' + BUYER_HASH + '/tickets');
      if (!ticketsResp.ok) {
        document.getElementById('content').innerHTML = '<div class="loading" style="color:var(--tg-red);">Failed to load tickets</div>';
        return;
      }
      const ticketsData = await ticketsResp.json();

      // Buyer name still comes from webhook logs (denormalized; no DB column for it)
      try {
        const logsResp = await fetch('/api/webhooks/logs?limit=200');
        if (logsResp.ok) {
          const logsData = await logsResp.json();
          const buyerLogs = (logsData.logs || []).filter(l => l.body && l.body.payment_id != null && (l.body.payer_email || '').toLowerCase() === BUYER_EMAIL.toLowerCase());
          if (buyerLogs.length > 0) {
            const first = buyerLogs[0].body;
            buyerInfo = { name: first.payer_name || '-', email: first.payer_email || BUYER_EMAIL };
          } else {
            buyerInfo = { name: '-', email: BUYER_EMAIL };
          }
        } else {
          buyerInfo = { name: '-', email: BUYER_EMAIL };
        }
      } catch(e) {
        buyerInfo = { name: '-', email: BUYER_EMAIL };
      }

      const toGroup = (raw) => {
        const g = {
          eventId: raw.eventId,
          eventName: raw.eventName,
          dayWeekTickets: [],
          transportTickets: [],
          otherTickets: [],
        };
        raw.tickets.forEach(t => {
          const ticket = { ticket_id: t.ticketId, ticket_name: t.ticketName };
          ticketsToGroup(g, ticket);
        });
        return g;
      };

      eventGroups = (ticketsData.events || []).map(toGroup);
      const orphans = ticketsData.unassignedTickets || [];
      if (orphans.length > 0) {
        unassignedGroup = toGroup({ eventId: '__unassigned__', eventName: 'Other tickets', tickets: orphans });
      } else {
        unassignedGroup = null;
      }

      // Flat lists, used by the global buyer-info checklist + purchased-tickets summary.
      // 'other' tickets are included in allTickets count but never count as
      // child registrations (they were excluded from the original flat lists too).
      const groups = allGroups();
      dayWeekTickets = [];
      transportTickets = [];
      let otherTickets = [];
      groups.forEach(g => {
        dayWeekTickets = dayWeekTickets.concat(g.dayWeekTickets);
        transportTickets = transportTickets.concat(g.transportTickets);
        otherTickets = otherTickets.concat(g.otherTickets);
      });
      allTickets = dayWeekTickets.concat(transportTickets).concat(otherTickets);

      const childResp = await fetch('/api/children/' + encodeURIComponent(BUYER_EMAIL));
      const childData = await childResp.json();
      savedChildren = {};
      childData.forEach(c => { savedChildren[c.ticketId] = c; });

      renderAll();
    }

    async function saveChild(ticketId) {
      const statusEl = document.getElementById('status-' + ticketId);
      const transportSelect = document.getElementById('transport-' + ticketId);
      const newTransport = transportSelect ? transportSelect.value : '';

      const name = document.getElementById('name-' + ticketId).value.trim();
      const age = document.getElementById('age-' + ticketId).value.trim();
      const school = document.getElementById('school-' + ticketId).value.trim();
      const languages = document.getElementById('lang-' + ticketId).value.trim();
      const emergencyPhone = document.getElementById('phone-' + ticketId).value.trim();

      const missing = [];
      if (!name) missing.push('Name');
      if (!age) missing.push('Age');
      if (!school) missing.push('School');
      if (!languages) missing.push('Languages');
      if (!emergencyPhone) missing.push('Emergency Phone');
      if (missing.length > 0) {
        statusEl.innerHTML = '<span class="status-msg status-err">Required: ' + missing.join(', ') + '</span>';
        return;
      }

      try {
        const resp = await fetch('/api/children/' + ticketId, {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            buyerEmail: BUYER_EMAIL,
            name: document.getElementById('name-' + ticketId).value,
            age: document.getElementById('age-' + ticketId).value,
            school: document.getElementById('school-' + ticketId).value,
            languages: document.getElementById('lang-' + ticketId).value,
            emergencyPhone: document.getElementById('phone-' + ticketId).value,
            medical: document.getElementById('medical-' + ticketId).value,
            additionalInfo: document.getElementById('info-' + ticketId).value,
          }),
        });

        if (!resp.ok) {
          const err = await resp.json();
          statusEl.innerHTML = '<span class="status-msg status-err">' + esc(err.error) + '</span>';
          return;
        }

        const transportResp = await fetch('/api/children/' + ticketId + '/transport', {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ transportTicketId: newTransport, buyerEmail: BUYER_EMAIL }),
        });

        if (!transportResp.ok) {
          const err = await transportResp.json();
          statusEl.innerHTML = '<span class="status-msg status-err">' + esc(err.error) + '</span>';
          setTimeout(() => { if (statusEl) statusEl.innerHTML = ''; }, 4000);
          return;
        }

        const childResp = await fetch('/api/children/' + encodeURIComponent(BUYER_EMAIL));
        const childData = await childResp.json();
        savedChildren = {};
        childData.forEach(c => { savedChildren[c.ticketId] = c; });

        statusEl.innerHTML = '<span class="status-msg status-ok">Saved</span>';
        // Clear the manual override so the now-complete child auto-collapses
        delete childManualState[ticketId];
        setTimeout(() => {
          renderAll();
        }, 600);
      } catch(e) {
        statusEl.innerHTML = '<span class="status-msg status-err">Failed to save</span>';
      }
    }

    loadData();

    (function() {
      var es = new EventSource('/api/events/stream');
      es.onmessage = function() { loadData(); };
      es.onerror = function() { setTimeout(function() { es.close(); es = new EventSource('/api/events/stream'); }, 5000); };
    })();
  </script>
</body>
</html>`);
});

export default router;
