const fs = require("fs");
const path = require("path");
const http = require("http");
const { Bot, Keyboard } = require("grammy");

// ================= SOZLAMALAR =================
const BOT_TOKEN =
  process.env.BOT_TOKEN || "9263791491:AAE0DmdeP0yB_eTIol8G_WWEJcqkWThbFb4";

// Adminlarning Telegram ID raqamlarini vergul bilan ajratib yozing:
const ADMIN_IDS = [5691120058, 8441650659, 323669044];

// Spamga qarshi tanaffus vaqti (soniyalarda)
const SPAM_KUTISH_VAQTI = 30;
// ==============================================

const bot = new Bot(BOT_TOKEN);

// 1. DOIMIY XOTIRA (JSON faylga saqlash)
const DB_FILE = path.join(__dirname, "bot_data.json");

let db = {
  xabarlar: {}, // "adminId_msgId": { talabaId, bolim, shikoyatRaqami, javobBerildi }
  foydalanuvchilar: [], // Noyob talabalar ID ro'yxati
  jamiShikoyatlar: 0,
};

// Fayldan ma'lumotlarni yuklash
if (fs.existsSync(DB_FILE)) {
  try {
    db = JSON.parse(fs.readFileSync(DB_FILE, "utf8"));
  } catch (e) {
    console.error("Bazani o'qishda xatolik, yangi baza yaratildi:", e.message);
  }
}

function bazaniSaqlash() {
  try {
    fs.writeFileSync(DB_FILE, JSON.stringify(db, null, 2));
  } catch (e) {
    console.error("Bazani saqlashda xatolik:", e.message);
  }
}

// Vaqtinchalik holatlar: userId => { qadam: "bolim" | "matn", bolim: "..." }
const foydalanuvchiHolati = new Map();
// Anti-spam xotirasi: userId => oxirgiYuborilganVaqt (ms)
const oxirgiShikoyatVaqti = new Map();

// Bo'limlar (Kategoriyalar) ro'yxati
const BOLIMLAR = [
  "📚 O‘quv jarayoni",
  "👨‍🏫 O‘qituvchilar",
  "🏢 Yotoqxona / Sharoitlar",
  "💡 Taklif va g‘oyalar",
  "🚨 Boshqa masala",
];

// Tugmalar (Keyboards)
const asosiyTugma = new Keyboard()
  .text("✍️ Anonim shikoyat / taklif yuborish")
  .row()
  .text("ℹ️ Bot haqida ma'lumot")
  .resized();

const bolimlarTugmasi = new Keyboard()
  .text("📚 O‘quv jarayoni")
  .text("👨‍🏫 O‘qituvchilar")
  .row()
  .text("🏢 Yotoqxona / Sharoitlar")
  .text("💡 Taklif va g‘oyalar")
  .row()
  .text("🚨 Boshqa masala")
  .row()
  .text("❌ Bekor qilish")
  .resized();

const bekorQilishTugma = new Keyboard().text("❌ Bekor qilish").resized();

// /start buyrug'i
bot.command("start", async (ctx) => {
  const userId = ctx.from.id;
  foydalanuvchiHolati.delete(userId);

  if (!ADMIN_IDS.includes(userId) && !db.foydalanuvchilar.includes(userId)) {
    db.foydalanuvchilar.push(userId);
    bazaniSaqlash();
  }

  if (ADMIN_IDS.includes(userId)) {
    await ctx.reply(
      "👨‍💻 **Admin panelga xush kelibsiz!**\n\n" +
        "• Talabalardan kelgan shikoyatlar bo‘limi va tartib raqami bilan keladi.\n" +
        "• Javob berish uchun xabarga **Reply** qiling.\n" +
        "• Statistikani ko‘rish uchun /stats buyrug‘ini bosing.",
      { parse_mode: "Markdown" },
    );
  } else {
    await ctx.reply(
      "👋 **Assalomu alaykum!**\n\n" +
        "O‘quv jarayoni, sharoitlar yoki boshqa masalalar bo‘yicha shikoyat va takliflaringizni **100% anonim** tarzda yuborishingiz mumkin.\n\n" +
        "🔒 *Ism-familiyangiz va profilingiz ma’muriyatga mutlaqo ko‘rinmaydi.*",
      { reply_markup: asosiyTugma, parse_mode: "Markdown" },
    );
  }
});

// 4. STATISTIKA PANELI (/stats - faqat adminlar uchun)
bot.command("stats", async (ctx) => {
  if (!ADMIN_IDS.includes(ctx.from.id)) return;

  const javobBerilganlar =
    Object.values(db.xabarlar).filter((x) => x.javobBerildi).length /
    ADMIN_IDS.length;

  await ctx.reply(
    "📊 **Bot statistikasi:**\n\n" +
      `👥 Foydalanuvchi talabalar soni: **${db.foydalanuvchilar.length} ta**\n` +
      `📩 Jami tushgan shikoyatlar: **${db.jamiShikoyatlar} ta**\n` +
      `✅ Javob berilgan shikoyatlar: **${Math.round(javobBerilganlar)} ta**`,
    { parse_mode: "Markdown" },
  );
});

// Ma'lumot tugmasi
bot.hears("ℹ️ Bot haqida ma'lumot", async (ctx) => {
  await ctx.reply(
    "🛡 **Maxfiylik kafolati:**\n" +
      "Xabaringiz yuborilganda tizim siz haqingizdagi barcha ma’lumotlarni o‘chiradi. " +
      "Ma’muriyat faqat siz tanlagan bo‘lim va yozgan xabaringizni ko‘radi.\n\n" +
      "Agar ma’muriyat javob yozsa, javob xabari shu bot orqali sizga keladi.",
    { parse_mode: "Markdown" },
  );
});

// Bekor qilish tugmasi
bot.hears("❌ Bekor qilish", async (ctx) => {
  foydalanuvchiHolati.delete(ctx.from.id);
  await ctx.reply("Amal bekor qilindi.", { reply_markup: asosiyTugma });
});

// 2. SHIKOYAT BOSHLASH -> BO'LIM TANLASH
bot.hears("✍️ Anonim shikoyat / taklif yuborish", async (ctx) => {
  const userId = ctx.from.id;
  if (ADMIN_IDS.includes(userId)) return;

  // 5. ANTI-SPAM TEKSHIRUVI
  const oxirgiVaqt = oxirgiShikoyatVaqti.get(userId) || 0;
  const otganSoniya = Math.floor((Date.now() - oxirgiVaqt) / 1000);

  if (otganSoniya < SPAM_KUTISH_VAQTI) {
    const qolgan = SPAM_KUTISH_VAQTI - otganSoniya;
    await ctx.reply(
      `⏳ Iltimos, yangi shikoyat yuborishdan oldin yana **${qolgan} soniya** kuting.`,
      {
        parse_mode: "Markdown",
      },
    );
    return;
  }

  foydalanuvchiHolati.set(userId, { qadam: "bolim" });
  await ctx.reply(
    "📂 **Shikoyat yoki taklif qaysi bo‘limga tegishli?**\nPastdan kerakli bo‘limni tanlang:",
    {
      reply_markup: bolimlarTugmasi,
      parse_mode: "Markdown",
    },
  );
});

// Barcha xabarlarni qayta ishlash
bot.on("message", async (ctx) => {
  const userId = ctx.from.id;
  const matn = ctx.message.text;

  // A) ADMIN JAVOB YOZGANDA (Reply)
  if (ADMIN_IDS.includes(userId)) {
    if (ctx.message.reply_to_message) {
      const key = `${userId}_${ctx.message.reply_to_message.message_id}`;
      const malumot = db.xabarlar[key];

      if (malumot) {
        try {
          await bot.api.sendMessage(
            malumot.talabaId,
            `🔔 **Ma’muriyatdan #${malumot.shikoyatRaqami}-sonli murojaatingizga javob keldi:**\n` +
              `📂 Bo‘lim: *${malumot.bolim}*\n` +
              "────────────────────",
            { parse_mode: "Markdown" },
          );
          await ctx.copyMessage(malumot.talabaId);
          await ctx.reply("✅ Javobingiz talabaga muvaffaqiyatli yuborildi!", {
            reply_to_message_id: ctx.message.message_id,
          });

          // Bazada javob berilganini belgilash
          malumot.javobBerildi = true;
          bazaniSaqlash();

          // 3. ADMINLARARO SINXRONIZATSIYA (Boshqa adminlarga xabar berish)
          for (const boshqaAdmin of ADMIN_IDS) {
            if (boshqaAdmin !== userId) {
              try {
                await bot.api.sendMessage(
                  boshqaAdmin,
                  `ℹ️ **#${malumot.shikoyatRaqami}-sonli shikoyatga** (${malumot.bolim}) boshqa admin tomonidan javob berildi.`,
                  { parse_mode: "Markdown" },
                );
              } catch (e) {}
            }
          }
        } catch (err) {
          await ctx.reply(
            "❌ Xatolik: Talaba botni bloklagan bo‘lishi mumkin.",
          );
        }
      } else {
        await ctx.reply(
          "⚠️ Bu xabar egasi topilmadi (noto‘g‘ri xabarga reply qildingiz).",
        );
      }
    } else {
      await ctx.reply(
        "ℹ️ Javob yozish uchun kelgan shikoyat xabariga **Reply** qiling.",
        {
          parse_mode: "Markdown",
        },
      );
    }
    return;
  }

  // B) TALABA HOLATINI TEKSHIRISH
  const holat = foydalanuvchiHolati.get(userId);

  // 1-qadam: Bo'lim tanlash
  if (holat && holat.qadam === "bolim") {
    if (matn && BOLIMLAR.includes(matn)) {
      foydalanuvchiHolati.set(userId, { qadam: "matn", bolim: matn });
      await ctx.reply(
        `✅ Tanlangan bo‘lim: **${matn}**\n\n` +
          "📝 **Endi shikoyat yoki taklifingizni yozing:**\n" +
          "*(Matn, rasm, video, ovozli xabar yoki hujjat yuborishingiz mumkin)*",
        { reply_markup: bekorQilishTugma, parse_mode: "Markdown" },
      );
    } else {
      await ctx.reply("⚠️ Iltimos, pastdagi tugmalardan birini tanlang:", {
        reply_markup: bolimlarTugmasi,
      });
    }
    return;
  }

  // 2-qadam: Shikoyatni qabul qilish va adminga yuborish
  if (holat && holat.qadam === "matn") {
    db.jamiShikoyatlar += 1;
    const raqam = db.jamiShikoyatlar;
    const tanlanganBolim = holat.bolim;
    let yuborildi = false;

    for (const adminId of ADMIN_IDS) {
      try {
        await bot.api.sendMessage(
          adminId,
          `📩 **Yangi anonim murojaat #${raqam}**\n` +
            `📂 Bo‘lim: **${tanlanganBolim}**\n` +
            "────────────────────",
          { parse_mode: "Markdown" },
        );
        const sentMsg = await ctx.copyMessage(adminId);

        db.xabarlar[`${adminId}_${sentMsg.message_id}`] = {
          talabaId: userId,
          bolim: tanlanganBolim,
          shikoyatRaqami: raqam,
          javobBerildi: false,
        };
        yuborildi = true;
      } catch (err) {
        console.error(`Admin (${adminId}) xatosi:`, err.message);
      }
    }

    if (yuborildi) {
      bazaniSaqlash();
      oxirgiShikoyatVaqti.set(userId, Date.now());
      await ctx.reply(
        `✅ **Murojaatingiz (#${raqam}) anonim tarzda yetkazildi!**\n` +
          "Ma’muriyat javobini shu yerda kuting.",
        { reply_markup: asosiyTugma, parse_mode: "Markdown" },
      );
    } else {
      await ctx.reply(
        "⚠️ Texnik xatolik yuz berdi. Adminlar botga /start bosganini tekshiring.",
        {
          reply_markup: asosiyTugma,
        },
      );
    }

    foydalanuvchiHolati.delete(userId);
    return;
  }

  // C) Boshqa kutilmagan xabarlar uchun
  await ctx.reply("Shikoyat yuborish uchun pastdagi tugmadan foydalaning 👇", {
    reply_markup: asosiyTugma,
  });
});

bot.catch((err) => console.error("Botda xatolik:", err));

// Render Web Service porti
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
