import tls from 'node:tls';

interface SendEmailResult {
  sent: boolean;
  reason?: string;
}

function encodeBase64(str: string): string {
  return Buffer.from(str, 'utf8').toString('base64');
}

async function sendViaSmtpTls(to: string, subject: string, textBody: string): Promise<SendEmailResult> {
  const host = process.env.SMTP_HOST || 'smtp.gmail.com';
  const port = Number(process.env.SMTP_PORT || 465);
  const user = process.env.SMTP_USER;
  const pass = process.env.SMTP_PASS;
  const from = process.env.SMTP_FROM || user;

  if (!user || !pass || !from) {
    return { sent: false, reason: 'SMTP credentials not configured' };
  }

  return new Promise((resolve) => {
    const socket = tls.connect({ host, port, servername: host }, () => {});
    socket.setEncoding('utf8');

    let step = 0;
    let buffer = '';

    const cleanup = (result: SendEmailResult) => {
      try {
        socket.destroy();
      } catch {
        // ignore
      }
      resolve(result);
    };

    const timer = setTimeout(() => cleanup({ sent: false, reason: 'SMTP timeout' }), 15000);

    const sendLine = (line: string) => {
      socket.write(`${line}\r\n`);
    };

    socket.on('error', (err) => {
      clearTimeout(timer);
      cleanup({ sent: false, reason: err.message });
    });

    socket.on('data', (chunk) => {
      buffer += chunk;
      const lines = buffer.split(/\r?\n/);
      buffer = lines.pop() || '';

      for (const line of lines) {
        if (!line) continue;
        // Wait for final line of multi-line SMTP response (code followed by space)
        if (/^\d{3}-/.test(line)) continue;
        const code = Number(line.slice(0, 3));

        if (step === 0 && code === 220) {
          step = 1;
          sendLine(`EHLO connectors.local`);
        } else if (step === 1 && code === 250) {
          step = 2;
          sendLine('AUTH LOGIN');
        } else if (step === 2 && code === 334) {
          step = 3;
          sendLine(encodeBase64(user));
        } else if (step === 3 && code === 334) {
          step = 4;
          sendLine(encodeBase64(pass));
        } else if (step === 4 && code === 235) {
          step = 5;
          sendLine(`MAIL FROM:<${from}>`);
        } else if (step === 5 && code === 250) {
          step = 6;
          sendLine(`RCPT TO:<${to}>`);
        } else if (step === 6 && (code === 250 || code === 251)) {
          step = 7;
          sendLine('DATA');
        } else if (step === 7 && code === 354) {
          step = 8;
          const msg = [
            `From: Connectors <${from}>`,
            `To: <${to}>`,
            `Subject: ${subject}`,
            'MIME-Version: 1.0',
            'Content-Type: text/plain; charset=utf-8',
            '',
            textBody,
            '.',
          ].join('\r\n');
          socket.write(`${msg}\r\n`);
        } else if (step === 8 && code === 250) {
          step = 9;
          sendLine('QUIT');
          clearTimeout(timer);
          cleanup({ sent: true });
          return;
        } else if (code >= 400) {
          clearTimeout(timer);
          cleanup({ sent: false, reason: line });
          return;
        }
      }
    });
  });
}

export async function sendResetCodeEmail(to: string, code: string): Promise<SendEmailResult> {
  const subject = 'Connectors Password Reset Code';
  const textBody = `Your Connectors password reset code is: ${code}\n\nThis code expires in 10 minutes. If you did not request this, you can ignore this email.`;

  if (process.env.RESEND_API_KEY) {
    try {
      const from = process.env.RESEND_FROM || 'Connectors <onboarding@resend.dev>';
      const resp = await fetch('https://api.resend.com/emails', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${process.env.RESEND_API_KEY}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ from, to: [to], subject, text: textBody }),
      });
      if (resp.ok) return { sent: true };
      const errText = await resp.text().catch(() => '');
      return { sent: false, reason: errText || `Resend HTTP ${resp.status}` };
    } catch (err) {
      return { sent: false, reason: err instanceof Error ? err.message : 'Resend failed' };
    }
  }

  return sendViaSmtpTls(to, subject, textBody);
}
