import 'dotenv/config';
import express from 'express';
import fs from 'fs';
import nodemailer from 'nodemailer';
import path from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT || 3000);
const IS_PRODUCTION = process.env.NODE_ENV === 'production';

function isEmailConfigured(): boolean {
  const hasSmtp = Boolean(process.env.SMTP_USER && process.env.SMTP_PASS);
  const hasResend = Boolean(process.env.RESEND_API_KEY);
  return hasSmtp || hasResend;
}

function sanitizeText(val: unknown, maxLen: number): string {
  if (typeof val !== 'string') return '';
  return val.trim().slice(0, maxLen);
}

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

async function startServer() {
  const app = express();
  app.set('trust proxy', 1);
  app.use(express.json({ limit: '10mb' }));

  app.get('/api/email-status', (_req, res) => {
    res.json({ configured: isEmailConfigured() });
  });

  app.post('/api/send-booking-email', async (req, res) => {
    try {
      const body = req.body as {
        recipients?: unknown;
        bookingCode?: unknown;
        trailName?: unknown;
        date?: unknown;
        timeSlot?: unknown;
        participantCount?: unknown;
        contactName?: unknown;
        pdfBase64?: unknown;
        filename?: unknown;
      };

      const rawRecipients = Array.isArray(body.recipients) ? body.recipients : [];
      const recipients = Array.from(
        new Set(
          rawRecipients
            .filter((item): item is string => typeof item === 'string')
            .map((e) => e.trim())
            .filter((e) => e.length >= 5 && e.length <= 160 && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e))
        )
      ).slice(0, 15);

      if (recipients.length === 0) {
        res.status(400).json({
          ok: false,
          configured: isEmailConfigured(),
          message: 'ไม่พบอีเมลผู้รับที่ถูกต้องสำหรับจัดส่งใบจอง',
        });
        return;
      }

      const bookingCode = sanitizeText(body.bookingCode, 40) || 'BOOKING';
      const trailName = sanitizeText(body.trailName, 180) || 'เส้นทางศึกษาธรรมชาติ อุทยานแห่งชาติแม่วาง';
      const date = sanitizeText(body.date, 20);
      const timeSlot = sanitizeText(body.timeSlot, 60);
      const contactName = sanitizeText(body.contactName, 120) || 'นักท่องเที่ยว';
      const participantCount = Math.min(15, Math.max(1, Number(body.participantCount) || 1));
      const pdfBase64 = typeof body.pdfBase64 === 'string' ? body.pdfBase64.trim() : '';
      const rawFilename = sanitizeText(body.filename, 120) || `ใบจองเดินป่า_${bookingCode}.pdf`;
      const filename = rawFilename.endsWith('.pdf') ? rawFilename : `${rawFilename}.pdf`;

      if (!pdfBase64 || pdfBase64.length > 8_000_000) {
        res.status(400).json({
          ok: false,
          configured: isEmailConfigured(),
          message: 'ข้อมูลไฟล์ PDF ไม่ถูกต้องหรือมีขนาดใหญ่เกินไป',
        });
        return;
      }

      const subject = `[อนุมัติใบจองเดินป่า ${bookingCode}] ${trailName} วันที่ ${date}`;
      const textBody = [
        `เรียน คุณ${contactName}`,
        '',
        'เจ้าหน้าที่อุทยานแห่งชาติแม่วาง ได้อนุมัติการจองเส้นทางเดินป่าของท่านในระบบห้องเรียนรู้ “ฅนเดินป่า” เรียบร้อยแล้ว',
        `รหัสอ้างอิง: ${bookingCode}`,
        `เส้นทาง: ${trailName}`,
        `วันที่เดินทาง: ${date}`,
        `รอบเวลา: ${timeSlot}`,
        `จำนวนผู้ร่วมเดินทาง: ${participantCount} ท่าน`,
        '',
        'กรุณานำไฟล์ PDF ใบจองเดินป่าที่แนบมากับอีเมลนี้ (หรือ QR Code) พร้อมบัตรประชาชนตัวจริงมาแสดงต่อเจ้าหน้าที่ก่อนเวลาออกเดินอย่างน้อย 20 นาที',
        'สอบถามข้อมูลเพิ่มเติม: อุทยานแห่งชาติแม่วาง โทร. 053-112-458 สายด่วน 1362',
      ].join('\n');

      const htmlBody = `
        <div style="font-family: 'Noto Sans Thai', Arial, sans-serif; color: #20372F; background: #F9F6EB; padding: 24px; border-radius: 12px; max-width: 600px;">
          <div style="background: #20372F; color: #F9F6EB; padding: 16px 20px; border-radius: 8px;">
            <p style="margin: 0; font-size: 12px; color: #F1CA30;">อุทยานแห่งชาติแม่วาง · ห้องเรียนรู้ “ฅนเดินป่า”</p>
            <h2 style="margin: 4px 0 0; font-size: 18px; color: #FFFFFF;">ใบยืนยันการจองเส้นทางเดินป่า (${escapeHtml(bookingCode)})</h2>
          </div>
          <div style="background: #FFFFFF; padding: 20px; border-radius: 8px; margin-top: 14px; border: 1px solid #518E45;">
            <p style="margin: 0 0 12px;">เรียน คุณ<strong>${escapeHtml(contactName)}</strong></p>
            <p style="margin: 0 0 12px; font-size: 14px;">การลงทะเบียนเดินป่าของท่านได้รับการอนุมัติจากเจ้าหน้าที่อุทยานแห่งชาติแม่วางเรียบร้อยแล้ว รายละเอียดดังนี้:</p>
            <table style="width: 100%; border-collapse: collapse; font-size: 14px;">
              <tr><td style="padding: 6px 0; color: #518E45; font-weight: bold;">รหัสอ้างอิง:</td><td style="padding: 6px 0;"><strong>${escapeHtml(bookingCode)}</strong></td></tr>
              <tr><td style="padding: 6px 0; color: #518E45; font-weight: bold;">เส้นทาง:</td><td style="padding: 6px 0;">${escapeHtml(trailName)}</td></tr>
              <tr><td style="padding: 6px 0; color: #518E45; font-weight: bold;">วันที่เดินทาง:</td><td style="padding: 6px 0;">${escapeHtml(date)}</td></tr>
              <tr><td style="padding: 6px 0; color: #518E45; font-weight: bold;">รอบเวลา:</td><td style="padding: 6px 0;">${escapeHtml(timeSlot)}</td></tr>
              <tr><td style="padding: 6px 0; color: #518E45; font-weight: bold;">จำนวนผู้ร่วมเดินป่า:</td><td style="padding: 6px 0;">${participantCount} ท่าน</td></tr>
            </table>
            <p style="margin: 16px 0 0; font-size: 13px; color: #334155;">
              กรุณาแสดงไฟล์ PDF ใบจองที่แนบมากับอีเมลนี้ พร้อมบัตรประชาชนตัวจริงต่อเจ้าหน้าที่ก่อนเวลาออกเดินอย่างน้อย 20 นาที
            </p>
          </div>
          <p style="margin: 14px 0 0; font-size: 12px; color: #475569;">
            อุทยานแห่งชาติแม่วาง จ.เชียงใหม่ · โทร. 053-112-458 · สายด่วนพิทักษ์ป่า 1362
          </p>
        </div>
      `;

      if (process.env.SMTP_USER && process.env.SMTP_PASS) {
        const smtpHost = process.env.SMTP_HOST || 'smtp.gmail.com';
        const smtpPort = Number(process.env.SMTP_PORT || 465);
        const transporter = nodemailer.createTransport({
          host: smtpHost,
          port: smtpPort,
          secure: smtpPort === 465,
          auth: {
            user: process.env.SMTP_USER,
            pass: process.env.SMTP_PASS,
          },
        });

        await transporter.sendMail({
          from: process.env.SMTP_FROM || process.env.SMTP_USER,
          to: recipients.join(', '),
          subject,
          text: textBody,
          html: htmlBody,
          attachments: [
            {
              filename,
              content: Buffer.from(pdfBase64, 'base64'),
              contentType: 'application/pdf',
            },
          ],
        });

        res.json({
          ok: true,
          configured: true,
          sentTo: recipients,
          message: `ส่งอีเมลใบจอง PDF ไปยัง ${recipients.join(', ')} อัตโนมัติเรียบร้อยแล้ว`,
        });
        return;
      }

      if (process.env.RESEND_API_KEY) {
        const resendFrom =
          process.env.SMTP_FROM || 'Mae Wang Nature Classroom <onboarding@resend.dev>';
        const apiRes = await fetch('https://api.resend.com/emails', {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${process.env.RESEND_API_KEY}`,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({
            from: resendFrom,
            to: recipients,
            subject,
            text: textBody,
            html: htmlBody,
            attachments: [
              {
                filename,
                content: pdfBase64,
              },
            ],
          }),
        });

        if (!apiRes.ok) {
          const errText = await apiRes.text();
          res.status(502).json({
            ok: false,
            configured: true,
            sentTo: [],
            message: `บริการส่งอีเมลแจ้งข้อผิดพลาด: ${errText.slice(0, 180)}`,
          });
          return;
        }

        res.json({
          ok: true,
          configured: true,
          sentTo: recipients,
          message: `ส่งอีเมลใบจอง PDF ไปยัง ${recipients.join(', ')} อัตโนมัติเรียบร้อยแล้ว`,
        });
        return;
      }

      res.status(503).json({
        ok: false,
        configured: false,
        sentTo: [],
        message:
          'ยังไม่ได้ตั้งค่ารหัสส่งอีเมลอัตโนมัติของเซิร์ฟเวอร์ (SMTP_USER / SMTP_PASS หรือ RESEND_API_KEY ใน Secrets)',
      });
    } catch (err) {
      res.status(500).json({
        ok: false,
        configured: isEmailConfigured(),
        sentTo: [],
        message:
          err instanceof Error
            ? `ส่งอีเมลไม่สำเร็จ: ${err.message}`
            : 'เกิดข้อผิดพลาดในการส่งอีเมลอัตโนมัติ',
      });
    }
  });

  if (!IS_PRODUCTION) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      const indexPath = path.join(distDir, 'index.html');
      if (fs.existsSync(indexPath)) {
        res.sendFile(indexPath);
      } else {
        res.status(404).send('Build output not found');
      }
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Server running on http://0.0.0.0:${PORT}`);
  });
}

void startServer();
