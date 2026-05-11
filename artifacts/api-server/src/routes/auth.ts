import { Router, type IRouter, type Request, type Response, type NextFunction } from "express";
import { createHash } from "crypto";
import { db } from "@workspace/db";
import { adminUsersTable } from "@workspace/db/schema";
import { eq } from "drizzle-orm";

const router: IRouter = Router();

function hashPassword(password: string): string {
  return createHash("sha256").update(password).digest("hex");
}

export function requireAuth(req: Request, res: Response, next: NextFunction) {
  const session = req.session as any;
  if (session && session.authenticated && session.userEmail) {
    next();
    return;
  }
  const accept = req.headers.accept || "";
  if (accept.includes("text/html")) {
    res.redirect("/api/webhooks/login");
  } else {
    res.status(401).json({ error: "Unauthorized" });
  }
}

router.get("/webhooks/login", async (_req: Request, res: Response) => {
  res.setHeader("Content-Type", "text/html");
  res.send(`<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>Login</title>
  <style>
    * { margin: 0; padding: 0; box-sizing: border-box; }
    body { font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; background: #0f172a; color: #e2e8f0; display: flex; align-items: center; justify-content: center; min-height: 100vh; }
    .card { background: #1e293b; border: 1px solid #334155; border-radius: 12px; padding: 40px; width: 100%; max-width: 400px; }
    .card h1 { font-size: 22px; color: #f1f5f9; margin-bottom: 8px; text-align: center; }
    .card .subtitle { color: #94a3b8; font-size: 14px; text-align: center; margin-bottom: 28px; }
    .form-group { margin-bottom: 16px; }
    .form-group label { display: block; font-size: 13px; color: #94a3b8; text-transform: uppercase; letter-spacing: 0.3px; margin-bottom: 6px; }
    .form-group input { width: 100%; background: #0f172a; border: 1px solid #334155; border-radius: 6px; padding: 12px 14px; color: #e2e8f0; font-size: 15px; font-family: inherit; }
    .form-group input:focus { outline: none; border-color: #3b82f6; }
    .btn { width: 100%; border: none; padding: 12px; border-radius: 6px; cursor: pointer; font-size: 15px; font-weight: 600; background: #3b82f6; color: white; transition: background 0.15s; margin-top: 8px; }
    .btn:hover { background: #2563eb; }
    .btn:disabled { opacity: 0.5; cursor: not-allowed; }
    .error { color: #f87171; font-size: 13px; text-align: center; margin-top: 12px; display: none; }
    .error.show { display: block; }
  </style>
</head>
<body>
  <div class="card">
    <h1>Login</h1>
    <p class="subtitle">Enter your email address and password.</p>
    <form id="loginForm" onsubmit="return handleSubmit(event)">
      <div class="form-group">
        <label>Email</label>
        <input type="email" id="email" placeholder="Email address" autofocus required>
      </div>
      <div class="form-group">
        <label>Password</label>
        <input type="password" id="password" placeholder="Password" required>
      </div>
      <button type="submit" class="btn" id="submitBtn">Login</button>
      <div class="error" id="errorMsg"></div>
    </form>
  </div>
  <script>
    async function handleSubmit(e) {
      e.preventDefault();
      const email = document.getElementById('email').value;
      const pw = document.getElementById('password').value;
      const errEl = document.getElementById('errorMsg');
      const btn = document.getElementById('submitBtn');
      errEl.className = 'error';
      btn.disabled = true;
      btn.textContent = 'Logging in...';
      try {
        const resp = await fetch('/api/webhooks/auth/login', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ email, password: pw }),
        });
        const data = await resp.json();
        if (resp.ok && data.status === 'ok') {
          window.location.href = '/';
        } else {
          errEl.textContent = data.error || 'Login failed.';
          errEl.className = 'error show';
        }
      } catch (err) {
        errEl.textContent = 'Something went wrong.';
        errEl.className = 'error show';
      }
      btn.disabled = false;
      btn.textContent = 'Login';
      return false;
    }
  </script>
</body>
</html>`);
});

router.get("/webhooks/auth/me", (req: Request, res: Response) => {
  const session = req.session as any;
  if (session && session.authenticated && session.userEmail) {
    res.json({ authenticated: true, email: session.userEmail });
  } else {
    res.status(401).json({ authenticated: false });
  }
});

const loginAttempts = new Map<string, { count: number; resetAt: number }>();

router.post("/webhooks/auth/login", async (req: Request, res: Response) => {
  try {
    const ip = req.ip ?? req.socket.remoteAddress ?? "unknown";
    const now = Date.now();
    const entry = loginAttempts.get(ip);
    if (entry && now < entry.resetAt) {
      if (entry.count >= 10) {
        res.status(429).json({ error: "Too many login attempts. Try again later." });
        return;
      }
      entry.count++;
    } else {
      loginAttempts.set(ip, { count: 1, resetAt: now + 60_000 });
    }

    const { email, password } = req.body;
    if (!email || !password) {
      res.status(400).json({ error: "Email and password are required." });
      return;
    }
    const users = await db.select().from(adminUsersTable).where(eq(adminUsersTable.email, email.toLowerCase().trim()));
    if (users.length === 0) {
      res.status(401).json({ error: "Invalid email or password." });
      return;
    }
    const user = users[0];
    if (hashPassword(password) !== user.passwordHash) {
      res.status(401).json({ error: "Invalid email or password." });
      return;
    }
    await db.update(adminUsersTable).set({ lastLoginAt: new Date() }).where(eq(adminUsersTable.id, user.id));
    (req.session as any).authenticated = true;
    (req.session as any).userEmail = user.email;
    res.json({ status: "ok" });
  } catch (err) {
    res.status(500).json({ error: "Login failed." });
  }
});

router.post("/webhooks/auth/logout", (req: Request, res: Response) => {
  req.session.destroy(() => {
    res.json({ status: "ok" });
  });
});

router.put("/webhooks/auth/change-password", async (req: Request, res: Response) => {
  try {
    const session = req.session as any;
    if (!session || !session.authenticated || !session.userEmail) {
      res.status(401).json({ error: "Not logged in." });
      return;
    }
    const { currentPassword, newPassword } = req.body;
    const users = await db.select().from(adminUsersTable).where(eq(adminUsersTable.email, session.userEmail));
    if (users.length === 0) {
      res.status(401).json({ error: "Account not found." });
      return;
    }
    const user = users[0];
    if (hashPassword(currentPassword) !== user.passwordHash) {
      res.status(401).json({ error: "Current password is incorrect." });
      return;
    }
    if (!newPassword || newPassword.length < 6) {
      res.status(400).json({ error: "New password must be at least 6 characters." });
      return;
    }
    await db.update(adminUsersTable).set({ passwordHash: hashPassword(newPassword) }).where(eq(adminUsersTable.id, user.id));
    res.json({ status: "ok" });
  } catch (err) {
    res.status(500).json({ error: "Password change failed." });
  }
});

export { hashPassword };
export default router;
