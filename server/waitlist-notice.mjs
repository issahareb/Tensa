const logo = '<img src="https://tensa.shop/apple-touch-icon.png" width="48" height="48" alt="TENSA" style="vertical-align:middle;margin-right:12px">';
const entities = {'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'};

export function waitlistNotice(email, createdAt) {
  const escapedEmail = email.replace(/[&<>"']/g, character => entities[character]);
  const date = new Intl.DateTimeFormat('de-DE', {
    dateStyle: 'medium', timeStyle: 'short', timeZone: 'Europe/Berlin',
  }).format(new Date(createdAt));

  return {
    subject: 'TENSA. | Neue Anmeldung für Drop 001',
    text: `Neue Anmeldung für Drop 001\nE-Mail: ${email}\nEingetragen am: ${date} (Berlin)\nStatus: Bestätigung ausstehend`,
    html: `<!doctype html>
<html lang="de"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"></head>
<body style="margin:0;background:#efede7;font-family:Arial,Helvetica,sans-serif;color:#131313">
<table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="background:#efede7"><tr><td align="center" style="padding:24px 12px">
<table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="max-width:560px;background:#fff">
<tr><td style="background:#131313;color:#fff;padding:22px 24px;font-size:26px;font-weight:bold;letter-spacing:1px">${logo} TENSA.</td></tr>
<tr><td style="padding:28px 24px">
<p style="margin:0 0 8px;color:#53514c;font-size:13px;font-weight:bold;letter-spacing:1px">DROP 001</p>
<h1 style="margin:0 0 18px;font-size:27px;line-height:1.2">Neue Anmeldung</h1>
<p style="margin:0 0 8px;line-height:1.55;overflow-wrap:anywhere;word-break:break-word"><strong>E-Mail</strong><br>${escapedEmail}</p>
<p style="margin:0 0 8px;line-height:1.55"><strong>Eingetragen am</strong><br>${date} Uhr (Berlin)</p>
<p style="margin:0;line-height:1.55"><strong>Status zum Zeitpunkt der Anmeldung</strong><br>Bestätigung ausstehend</p>
</td></tr></table></td></tr></table>
</body></html>`,
  };
}

export function customerConfirmation(link) {
  return {
    subject: 'TENSA. | Bestätige deine Anmeldung für Drop 001',
    text: `Bestätige deine E-Mail-Adresse über diesen Link: ${link} . Er gilt 24 Stunden. Zum Launch erhältst du deinen 15-%-Code für deinen ersten Einkauf aus Drop 001.`,
    html: `<html lang="de"><body style="margin:0;background:#efede7;font-family:Arial,Helvetica,sans-serif;color:#131313">
<div style="max-width:560px;margin:24px auto;background:#fff">
<div style="background:#131313;color:#fff;padding:22px 24px;font-size:26px;font-weight:bold">${logo} TENSA.</div>
<div style="padding:28px 24px"><p style="font-size:13px;letter-spacing:1px">DROP 001 · WASHED BLACK</p>
<h1 style="font-size:28px">Du bist fast dabei.</h1>
<p style="line-height:1.55">Bestätige deine E-Mail-Adresse. Sobald unser erster Hoodie droppt, schicken wir dir deinen persönlichen 15-%-Code für deinen ersten Einkauf aus Drop 001.</p>
<p style="margin:24px 0"><a href="${link}" style="display:inline-block;background:#131313;color:white;padding:14px 20px;text-decoration:none;font-weight:bold">Anmeldung bestätigen</a></p>
<p style="font-size:13px;color:#565656">Der Link gilt 24 Stunden. Falls du dich nicht angemeldet hast, kannst du diese Mail ignorieren. Dein Rabatt ist nicht mit anderen Aktionen kombinierbar.</p>
<p style="font-size:13px">Bei Fragen erreichst du uns unter support@tensa.shop.</p></div></div></body></html>`,
  };
}
