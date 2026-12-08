import { NextResponse } from 'next/server';

export async function GET() {
  return NextResponse.json({ status: 'LG Master Bot Webhook is active!' });
}

export async function POST(req: Request) {
  try {
    const body = await req.json();
    const message = body?.message;

    if (message && message.text && message.text.startsWith('/start')) {
      const chatId = message.chat.id;
      const firstName = message.from?.first_name || 'ជាងបច្ចេកទេស';
      const botToken = process.env.TELEGRAM_BOT_TOKEN;

      const welcomeText = `សួស្តី <b>${firstName}</b>! 👋\n\nសូមស្វាគមន៍មកកាន់ <b>LG Master Installation Club</b> 🏆\n\nនៅក្នុងកម្មវិធីនេះ អ្នកអាច៖\n✅ ស្កេនលេខស៊េរីម៉ាស៊ីនត្រជាក់ LG ដើម្បីសន្សំពិន្ទុ\n🎁 ប្តូរយករង្វាន់ និងសម្ភារៈជាងជាច្រើន\n🎬 ទស្សនាវីដេអូបង្រៀនបច្ចេកទេសថ្មីៗ\n\n👇 សូមចុចប៊ូតុងខាងក្រោមដើម្បីបើកកម្មវិធី៖`;

      await fetch(`https://api.telegram.org/bot${botToken}/sendMessage`, {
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
                  web_app: { url: 'https://lgmasterclub.vercel.app' }
                }
              ]
            ]
          }
        })
      });
    }

    return NextResponse.json({ ok: true });
  } catch (error) {
    console.error('Webhook Error:', error);
    return NextResponse.json({ ok: false }, { status: 200 });
  }
}