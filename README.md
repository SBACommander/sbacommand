# SBAcommand — Deployment Guide
## "SBA Mastery, On Demand"

---

## Folder Structure

```
sbacommand-backend/
├── api/
│   └── chat.js          ← Secure API proxy (Vercel serverless function)
├── lib/
│   ├── rateLimit.js     ← Rate limiter: 20/hr, 50/day per IP
│   └── systemPrompt.js  ← SBA knowledge base (update when new SOPs drop)
├── public/
│   └── index.html       ← The SBAcommand frontend
├── .env.example         ← Environment variable template
├── package.json
└── vercel.json
```

---

## Prerequisites

1. **Node.js** — verify with `node --version`. Install at nodejs.org if needed.
2. **Vercel account** — free at vercel.com (sign up with GitHub)
3. **GitHub account** — free at github.com
4. **Anthropic API key** — from console.anthropic.com
5. **Spend cap set** — console.anthropic.com → Settings → Limits → $50/mo recommended

---

## Deploy in 5 Steps

### 1. Install Vercel CLI
```bash
npm install -g vercel
vercel login
```

### 2. Push to GitHub
```bash
cd sbacommand-backend
git init
git add .
git commit -m "SBAcommand initial deploy"
# Create a new repo at github.com named "sbacommand", then:
git remote add origin https://github.com/YOURUSERNAME/sbacommand.git
git push -u origin main
```

### 3. Deploy
```bash
vercel        # preview deploy — test it first
vercel --prod # production deploy
```
Vercel gives you a live URL: `https://sbacommand-abc123.vercel.app`

### 4. Add Environment Variables
```bash
vercel env add ANTHROPIC_API_KEY
# paste: sk-ant-...

vercel env add IP_SALT
# type: sbacommand-2026-anyRandomString

vercel --prod  # redeploy so env vars take effect
```

### 5. Test
Visit your Vercel URL, ask a question, confirm you get a real answer.

---

## Add a Custom Domain

1. Buy `sbacommand.com` at namecheap.com (~$12/yr)
2. Vercel dashboard → Project → Settings → Domains → Add `sbacommand.com`
3. Copy the DNS records Vercel provides into Namecheap
4. Wait 10–30 min for propagation
5. SSL is automatic — done

---

## Rate Limits

| Window | Limit | Change in |
|--------|-------|-----------|
| Per hour per IP | 20 requests | `lib/rateLimit.js` → LIMITS.hour.max |
| Per day per IP | 50 requests | `lib/rateLimit.js` → LIMITS.day.max |

---

## Updating the Knowledge Base

When SBA publishes new SOPs or Policy Notices:
1. Open `lib/systemPrompt.js`
2. Add the new document following the existing format
3. Redeploy: `vercel --prod`

---

## Cost Estimates (with prompt caching)

| Monthly queries | Est. AI cost |
|----------------|--------------|
| 1,000           | ~$5          |
| 10,000          | ~$50         |
| 100,000         | ~$500        |

Vercel hosting: free on Hobby plan.

---

## Common Issues

**"Error: No response content"** → API key not set. Run `vercel env add ANTHROPIC_API_KEY`.

**"API error 401"** → Wrong API key. Check console.anthropic.com.

**"API error 429"** → Anthropic rate limit or spend cap hit. Check console.anthropic.com → Usage.

**Site loads but queries fail** → Env vars not applied. Run `vercel --prod` after adding them.
