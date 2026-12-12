const http = require("http");
const { Bot, Keyboard } = require("grammy");

// ================= SOZLAMALAR =================
const BOT_TOKEN =
  process.env.BOT_TOKEN || "9263791491:AAE0DmdeP0yB_eTIol8G_WWEJcqkWThbFb4";
const ADMIN_IDS = [8441650659, 323669044]; // O'zingizning ID raqamlaringizni yozing
// ==============================================

const bot = new Bot(BOT_TOKEN);
const anonimXabarlar = new Map();
const shikoyatHolati = new Set();

const asosiyTugma = new Keyboard()
  .text("✍️ Anonim shikoyat / taklif yuborish")
  .row()
  .text("ℹ️ Bot haqida ma'lumot")
  .resized();

const bekorQilishTugma = new Keyboard().text("❌ Bekor qilish").resized();

bot.command("start", async (ctx) => {
  const userId = ctx.from.id;
  shikoyatHolati.delete(userId);

  if (ADMIN_IDS.includes(userId)) {
    await ctx.reply(
      "👨‍💻 **Admin panelga xush kelibsiz!**\n\n" +
        "Biror shikoyatga javob bermoqchi bo'lsangiz, o'sha xabarga **Reply** qilib yozing.",
      { parse_mode: "Markdown" },
    );
  } else {
    await ctx.reply(
      "👋 **Assalomu alaykum!**\n\n" +
        "O'z shikoyat va takliflaringizni **100% anonim** tarzda yuborishingiz mumkin.",
      { reply_markup: asosiyTugma, parse_mode: "Markdown" },
    );
  }
});

bot.hears("ℹ️ Bot haqida ma'lumot", async (ctx) => {
  await ctx.reply(
    "🛡 **Maxfiylik kafolati:**\n" +
      "Ma'muriyat faqat siz yozgan matn, rasm yoki hujjatni ko'radi. Shaxsingiz sir saqlanadi.",
    { parse_mode: "Markdown" },
  );
});

bot.hears("✍️ Anonim shikoyat / taklif yuborish", async (ctx) => {
  if (ADMIN_IDS.includes(ctx.from.id)) return;
  shikoyatHolati.add(ctx.from.id);
  await ctx.reply("📝 **Marhamat, shikoyat yoki taklifingizni yozing:**", {
    reply_markup: bekorQilishTugma,
    parse_mode: "Markdown",
  });
});

bot.hears("❌ Bekor qilish", async (ctx) => {
  shikoyatHolati.delete(ctx.from.id);
  await ctx.reply("Amal bekor qilindi.", { reply_markup: asosiyTugma });
});

bot.on("message", async (ctx) => {
  const userId = ctx.from.id;

  if (ADMIN_IDS.includes(userId)) {
    if (ctx.message.reply_to_message) {
      const key = `${userId}_${ctx.message.reply_to_message.message_id}`;
      const talabaId = anonimXabarlar.get(key);

      if (talabaId) {
        try {
          await bot.api.sendMessage(
            talabaId,
            "🔔 **Ma'muriyatdan shikoyatingizga javob keldi:**",
            {
              parse_mode: "Markdown",
            },
          );
          await ctx.copyMessage(talabaId);
          await ctx.reply("✅ Javobingiz talabaga yuborildi!");
        } catch (err) {
          await ctx.reply(
            "❌ Xatolik: Talaba botni bloklagan bo'lishi mumkin.",
          );
        }
      } else {
        await ctx.reply("⚠️ Bu xabar egasi topilmadi.");
      }
    } else {
      await ctx.reply(
        "ℹ️ Javob yozish uchun shikoyat xabariga **Reply** qiling.",
        { parse_mode: "Markdown" },
      );
    }
    return;
  }

  if (shikoyatHolati.has(userId)) {
    let yuborildi = false;
    for (const adminId of ADMIN_IDS) {
      try {
        await bot.api.sendMessage(
          adminId,
          "📩 **Yangi anonim shikoyat / taklif keldi:**",
          {
            parse_mode: "Markdown",
          },
        );
        const sentMsg = await ctx.copyMessage(adminId);
        anonimXabarlar.set(`${adminId}_${sentMsg.message_id}`, userId);
        yuborildi = true;
      } catch (err) {
        console.error(`Admin (${adminId}) xatosi:`, err.message);
      }
    }

    if (yuborildi) {
      await ctx.reply("✅ **Xabaringiz anonim tarzda yetkazildi!**", {
        reply_markup: asosiyTugma,
        parse_mode: "Markdown",
      });
    } else {
      await ctx.reply("⚠️ Texnik xatolik yuz berdi.", {
        reply_markup: asosiyTugma,
      });
    }
    shikoyatHolati.delete(userId);
    return;
  }

  await ctx.reply("Shikoyat yuborish uchun pastdagi tugmadan foydalaning 👇", {
    reply_markup: asosiyTugma,
  });
});

bot.catch((err) => console.error("Bot xatosi:", err));

// Render Web Service portini ochiq ushlab turish uchun oddiy HTTP server
const PORT = process.env.PORT || 3000;
http
  .createServer((req, res) => {
    res.writeHead(200, { "Content-Type": "text/plain" });
    res.end("Bot 24/7 ishlamoqda!");
  })
  .listen(PORT, () => {
    console.log(`Server ${PORT}-portda ishga tushdi`);
  });

bot.start();
