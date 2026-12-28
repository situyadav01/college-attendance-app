# Email Delivery Setup (SMTP)

The Attendance Portal sends **account activation codes**, **email verification OTPs**, **password reset tokens**, and **monthly attendance reports** through a queued SMTP transport (`server/src/core/mail.ts`) with automatic retries and delivery logging in `NotificationModel`.

## 1. Environment Variables (`server/.env`)

```env
SMTP_ENABLED=true
SMTP_HOST=smtp.gmail.com
SMTP_PORT=587
SMTP_USER=your-sender@gmail.com
SMTP_PASS=your-app-password-here
MAIL_FROM="GEC West Champaran Attendance <your-sender@gmail.com>"
```

When `SMTP_ENABLED=true`, the server validates at startup that `SMTP_HOST`, `SMTP_USER`, and `SMTP_PASS` are all present and fails fast otherwise.

## 2. Recommended Providers

### Gmail (App Password — free, fast for small colleges)
1. Enable **2-Step Verification** on the college Google account.
2. Open Google Account → **Security → App Passwords** → create one for "Mail".
3. Set `SMTP_HOST=smtp.gmail.com`, `SMTP_PORT=587`, `SMTP_USER=<gmail>`, `SMTP_PASS=<16-char-app-password>`.

### Brevo (Sendinblue — free tier ~300 emails/day)
- `SMTP_HOST=smtp-relay.brevo.com`, `SMTP_PORT=587`
- Use your Brevo SMTP login & SMTP key.

### SendGrid
- `SMTP_HOST=smtp.sendgrid.net`, `SMTP_PORT=587`
- `SMTP_USER=apikey`, `SMTP_PASS=<your-sendgrid-api-key>`

### Amazon SES
- `SMTP_HOST=email-smtp.<region>.amazonaws.com`, `SMTP_PORT=587`
- Use SES SMTP credentials generated in IAM.

## 3. Test Delivery

```bash
cd server
npm run mail:test -- --to your-email@gmail.com
```

If students do not have working email addresses yet, College Admins can still print or download the **one-time Activation Sheet** after importing students (`Admin → Students → Upload Excel`).
