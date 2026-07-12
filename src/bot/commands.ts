import type { Bot } from "grammy";
import { getSessionForChat } from "../agent/session.js";
import { preferenceRepo } from "../repositories/preferenceRepo.js";

const HELP = `*Dukaan Assistant* — apni dukaan chat se chalao.

*English:*
• "50 packets Maggi came in, cost ₹12, MRP ₹14"
• "make a bill: 2kg sugar, 1 Aashirvaad atta, 4 Maggi, UPI"
• "drop the butter, make it 6 Maggi"
• "how much sugar is left?" / "what's running out?"
• "put ₹500 on Ramesh's credit" / "Ramesh paid ₹300"
• "today's sales?" / "make this week's sales deck"

*Hinglish / Hindi bhi chalega:*
• "50 maggi aayi, cost 12, mrp 14"
• "bill bana: 2kg cheeni, 4 maggi, UPI se"
• "butter hata do, maggi 6 kar do"
• "cheeni kitni bachi hai?" / "kya khatam ho raha hai?"
• "Ramesh ke naam 500 udhaar daal" / "Ramesh ne 300 diya"
• "aaj ka hisaab bata" / "iss hafte ki sales report bana"

*Photos bhi bhej sakte ho:*
• Bill/invoice ki photo → items read karke system mein bill banayega
• Product ki photo → pehchan kar stock/price batayega

Commands: /start /help /profile /new`;

export function registerCommands(bot: Bot): void {
  bot.command("start", async (ctx) => {
    console.log(`[/start] from user ${ctx.from?.id} in chat ${ctx.chat?.id}`);
    await ctx.reply(
      "Namaste! Main aapki Dukaan Assistant hoon — inventory, GST bills, khata, daily close, PDF invoices, aur sales reports.\n\nHinglish, Hindi, ya English — jo bhi likho, samajh lunga. /help dekho examples ke liye.",
      { parse_mode: "Markdown" }
    );
  });

  bot.command("help", async (ctx) => {
    await ctx.reply(HELP, { parse_mode: "Markdown" });
  });

  bot.command("profile", async (ctx) => {
    const p = preferenceRepo.getShopProfile();
    await ctx.reply(
      [
        `*${p.shopName}*`,
        `GSTIN: ${p.gstNumber ?? "not set"}`,
        `Address: ${p.address ?? "not set"}`,
        `Phone: ${p.phone ?? "not set"}`,
        `Default GST: ${p.defaultGstRate}%`,
        `Default payment: ${p.defaultPaymentMode}`,
        `Default atta: ${p.defaultAttaSku ?? "not set"}`,
      ].join("\n"),
      { parse_mode: "Markdown" }
    );
  });

  const clearChat = async (ctx: { chat?: { id: number }; reply: (t: string) => Promise<unknown> }) => {
    if (ctx.chat) {
      await getSessionForChat(ctx.chat.id).clearSession();
    }
    await ctx.reply("Started a fresh chat. Your shop preferences are unchanged.");
  };

  bot.command("new", clearChat);
  bot.command("reset", clearChat);
}
