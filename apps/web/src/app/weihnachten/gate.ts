// Standalone document. No hub, account, fonts, game hints or outside requests.
export function gate(status = 200) {
  const message =
    status === 401
      ? "Das Passwort stimmt nicht."
      : status === 429
        ? "Zu viele Versuche. Bitte warte eine Minute."
        : status === 200
          ? ""
          : "Öffnen gerade nicht möglich. Bitte versuche es erneut.";
  return `<!doctype html>
<html lang="de">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex,nofollow,noarchive">
<meta name="theme-color" content="#071224">
<link rel="icon" href="data:,">
<title>Passwort erforderlich</title>
<style>
*{box-sizing:border-box}
body{margin:0;min-height:100vh;min-height:100svh;display:grid;place-items:center;
  background:radial-gradient(ellipse at 50% 12%,#172b46,#081426 57%,#050e1d);
  color:#fff9f0;font:16px/1.45 system-ui,sans-serif}
main{width:min(350px,88vw);padding-block:32px;text-align:center}
svg{display:block;stroke:currentColor;fill:none;stroke-width:1.75;stroke-linecap:round;stroke-linejoin:round}
.mark{margin:0 auto 22px;padding:15px;width:62px;height:62px;color:#ffdbb6;
  background:#ffffff08;border:1px solid #ffdbb640;border-radius:50%}
label{display:block;font-size:clamp(22px,6.6vw,27px);line-height:1.2;font-weight:550;letter-spacing:-.04em;margin:0 0 23px}
.field{display:flex;align-items:center;border:1px solid #ffffff44;border-radius:17px;
  padding:6px;gap:6px;background:#06112399;box-shadow:0 8px 36px #0002}
.field:focus-within{border-color:#ffdbb6;box-shadow:0 0 0 3px #ffdbb619}
input{display:block;flex:1;min-width:0;background:transparent;color:inherit;outline:0;
  border:none;padding:10px;font:inherit;caret-color:#ffdbb6}
input::placeholder{color:#a7b6cc}
button{border:none;cursor:pointer;background:#ffdbb6;color:#111d31;display:grid;place-items:center;
  width:46px;height:46px;flex:none;border-radius:12px}
button:hover{background:#ffead6}
button:focus-visible{outline:2px solid white;outline-offset:3px}
p{font-size:15px;color:#ffcbb8;margin:14px 0 0}
</style>
</head>
<body>
<main>
<svg class="mark" viewBox="0 0 24 24" aria-hidden="true"><rect x="4" y="10" width="16" height="12" rx="3"/><path d="M7 10V7a5 5 0 1 1 10 0v3M12 15v2"/></svg>
<form method="post" action="/weihnachten" autocomplete="off">
<label for="password">Passwort eingeben</label>
<div class="field">
<input type="password" id="password" name="password" placeholder="Passwort" required maxlength="256" autofocus${message ? ' aria-describedby="error"' : ""}>
<button aria-label="Öffnen" type="submit"><svg width="24" height="24" viewBox="0 0 24 24" aria-hidden="true"><path d="M4 12h16m-7-7 7 7-7 7"/></svg></button>
</div>
${message ? '<p id="error" role="alert">' + message + "</p>" : ""}
</form>
</main>
</body>
</html>`;
}
