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
<tr><td style="background:#131313;color:#fff;padding:22px 24px;font-size:26px;font-weight:bold;letter-spacing:1px">TENSA.</td></tr>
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
