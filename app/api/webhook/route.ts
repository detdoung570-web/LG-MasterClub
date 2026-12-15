import crypto from 'crypto';
import { NextResponse } from 'next/server';

export const dynamic = 'force-dynamic';
export const revalidate = 0;

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function isValidWebhookSecret(req: Request): boolean {
  const configuredSecret = process.env.TELEGRAM_WEBHOOK_SECRET?.trim();
  if (!configuredSecret) return true;
  const providedSecret = req.headers.get('x-telegram-bot-api-secret-token')?.trim() ?? '';
  if (!providedSecret) return false;
  const a = Buffer.from(configuredSecret);
  const b = Buffer.from(providedSecret);
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

export async function GET() {
  return NextResponse.json(
    { status: 'LG Master Bot Webhook is active!' },
    { headers: { 'Cache-Control': 'no-store' } }
  );
}

export async function POST(req: Request) {
  if (!isValidWebhookSecret(req)) {
    return NextResponse.json({ ok: false, error: 'Unauthorized' }, { status: 401 });
  }

  try {
    const body = (await req.json()) as {
      message?: {
        text?: string;
        chat?: { id?: number | string };
        from?: { first_name?: string };
      };
    };
    const message = body?.message;

    if (
      message &&
      typeof message.text === 'string' &&
      message.text.startsWith('/start')
    ) {
      const chatId = message.chat?.id;
      const botToken = process.env.TELEGRAM_BOT_TOKEN?.trim();
      if (!botToken || !chatId) {
        return NextResponse.json({ ok: true });
      }

      const rawFirstName =
        typeof message.from?.first_name === 'string' && message.from.first_name.trim()
          ? message.from.first_name.trim()
          : 'ជាងបច្ចេកទេស';
      const firstName = escapeHtml(rawFirstName);
      const appUrl = (
        process.env.APP_URL?.trim() || 'https://lgmasterclub.vercel.app'
      ).replace(/\/+$/, '');

      const welcomeText = `សួស្តី <b>${firstName}</b>! 👋\n\nសូមស្វាគមន៍មកកាន់ <b>LG Master Installation Club</b> 🏆\n\nនៅក្នុងកម្មវិធីនេះ អ្នកអាច៖\n✅ ស្កេនលេខស៊េរីម៉ាស៊ីនត្រជាក់ LG ដើម្បីសន្សំពិន្ទុ\n🎁 ប្តូរយករង្វាន់ និងសម្ភារៈជាងជាច្រើន\n🎬 ទស្សនាវីដេអូបង្រៀនបច្ចេកទេសថ្មីៗ\n\n👇 សូមចុចប៊ូតុងខាងក្រោមដើម្បីបើកកម្មវិធី៖`;

      const tgRes = await fetch(
        `https://api.telegram.org/bot${botToken}/sendMessage`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            chat_id: chatId,
            text: welcomeText,
            parse_mode: 'HTML',
            reply_markup: {
              inline_keyboard: [
                [
                  {
                    text: '🚀 Open App (បើកកម្មវិធី)',
                    web_app: { url: appUrl },
                  },
                ],
              ],
            },
          }),
        }
      );

      if (!tgRes.ok) {
        console.error('Telegram sendMessage failed with status:', tgRes.status);
      }
    }

    return NextResponse.json({ ok: true });
  } catch (error) {
    console.error('Webhook Error:', error);
    return NextResponse.json({ ok: false }, { status: 200 });
  }
}