import nodemailer from 'nodemailer';

export interface SecurityAlertPayload {
  adminEmail: string;
  organizationName: string;
  attemptedUsername: string;
  attemptCount: number;
  occurredAt: string;
}

export async function sendBruteForceAlertEmail(payload: SecurityAlertPayload): Promise<{
  notified: boolean;
  preview: string;
}> {
  const subject = `[Peringatan Keamanan] Percobaan Login Gagal Berulang - ${payload.organizationName}`;
  const textBody = [
    `Halo Admin ${payload.organizationName},`,
    '',
    `Sistem mendeteksi percobaan login gagal berturut-turut sebanyak ${payload.attemptCount} kali.`,
    `Username yang dicoba: ${payload.attemptedUsername}`,
    `Waktu kejadian: ${payload.occurredAt}`,
    `Tindakan sistem: Akun dikunci sementara selama 15 menit (rate limit).`,
    '',
    'Silakan periksa halaman Audit Log & Keamanan pada dashboard KasLedger Anda.',
  ].join('\n');

  const smtpHost = process.env.SMTP_HOST;
  const smtpPort = Number(process.env.SMTP_PORT || 587);
  const smtpUser = process.env.SMTP_USER;
  const smtpPass = process.env.SMTP_PASS;
  const smtpFrom = process.env.SMTP_FROM || 'security@kasledger.local';

  try {
    if (smtpHost && smtpUser && smtpPass) {
      const transporter = nodemailer.createTransport({
        host: smtpHost,
        port: smtpPort,
        secure: smtpPort === 465,
        auth: { user: smtpUser, pass: smtpPass },
      });
      await transporter.sendMail({
        from: smtpFrom,
        to: payload.adminEmail,
        subject,
        text: textBody,
      });
      return {
        notified: true,
        preview: `Terkirim ke ${payload.adminEmail} via SMTP (${smtpHost})`,
      };
    }

    // Fallback: Nodemailer JSON transport so RFC822 dispatch succeeds cleanly in preview without external SMTP
    const jsonTransporter = nodemailer.createTransport({ jsonTransport: true });
    const info = await jsonTransporter.sendMail({
      from: smtpFrom,
      to: payload.adminEmail,
      subject,
      text: textBody,
    });
    return {
      notified: Boolean(info.messageId),
      preview: `Notifikasi email dicatat untuk ${payload.adminEmail} (SMTP belum dikonfigurasi)`,
    };
  } catch (err) {
    console.error('Failed to send brute-force alert email:', err);
    return {
      notified: false,
      preview: `Gagal mengirim email ke ${payload.adminEmail}`,
    };
  }
}
