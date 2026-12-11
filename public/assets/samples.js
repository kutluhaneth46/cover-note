// Sample notes, written the way people really leave them on their last afternoon.
export const SAMPLES = [
  {
    id: "platform",
    tab: "Platform engineer",
    fromLabel: "Mira",
    coverLabel: "Theo",
    awayFrom: "2026-12-19",
    awayUntil: "2027-01-05",
    notes: `ok brain dump before I go, sorry it's messy

- code freeze starts Dec 21. nothing merges to main after that unless Jonas signs off, he's the release manager over the break
- the TLS cert for status.internal expires Dec 28!! renewal is NOT automatic for that one, the runbook is in the infra wiki under "manual certs"
- nightly backup job sometimes fails on the first try, please check the #ops-alerts channel every morning and rerun it if it's red
- waiting on Priya from security to approve the new VPN config. she said she'd reply by Dec 22. if she approves, roll it out to staging only
- we already decided to stay on Postgres 15 until Q1, please don't let anyone talk you into the upgrade during the freeze
- do not touch the old billing cron on box-7, nobody knows what it does and it breaks invoices if restarted
- vendor call with Hostline on Jan 2 at 10:00, you just need to listen in and take notes on the pricing change
- for anything about the k8s cluster ask Sam, for DNS ask Lena
- the on-call swap with Ade for Dec 30 is still not confirmed, someone needs to chase that`,
  },
  {
    id: "support",
    tab: "Support lead",
    fromLabel: "Dani",
    coverLabel: "Ola",
    awayFrom: "2026-12-22",
    awayUntil: "2027-01-04",
    notes: `Handover notes for the holidays

Escalations: Brightwave Foods has an open P1 about missing invoices. Engineering (Marco) is on it, promised a fix by Dec 23. Please update the customer every day at 4pm even if there is no news, they are very nervous.

Every morning: check the queue for anything tagged "refund over 500" and approve or reject before noon. Anything over 2000 needs Kim's approval, not ours.

Macros: we agreed last week to stop offering free months as compensation. Use the 20% credit macro instead. Please don't reopen this with the team, it was a long fight.

Careful: the Zendesk to Slack bridge is fragile. If it stops posting, do not reinstall the app, just ping Marco.

The holiday hours banner has to go live on the help center on Dec 24 and come down on Dec 27. I have not written the text yet, sorry.

Northlake Clinic renewal call on Dec 30, Kim is leading, you only need to send the usage report before it. The report template is in the shared drive, I don't remember the folder name.

Questions about billing go to Kim, anything about the API goes to Marco.`,
  },
  {
    id: "ops",
    tab: "Agency ops",
    fromLabel: "Can",
    coverLabel: "Elif",
    awayFrom: "2026-12-24",
    awayUntil: "2027-01-07",
    notes: `Elif, thanks a lot for covering!

Payroll: December payroll must be submitted in the payroll portal by Dec 28 at the latest, the numbers are already approved by Selin. Just press submit and screenshot the confirmation.

Invoices: three client invoices go out on Jan 2 (Atlas, Mavi Studio, Northpine). Drafts are ready in the accounting tool, check the hours against the timesheets first.

Still waiting on Mavi Studio to sign the 2027 retainer. Their contact is Deniz. If they sign, forward it to legal, do not change the price.

We decided to move to the new office cleaning company from January, contract is signed, nothing to do unless they don't show up on Jan 5.

Please do NOT pay the old printer lease invoice if it arrives again. We cancelled it in October and they keep billing us.

Every Monday: export the bank statement and drop it in the finance folder for the accountant.

For anything legal ask Burcu. For laptops and accounts ask Mert.

The office alarm code changes on Jan 1 and I don't know the new code yet.`,
  },
];
