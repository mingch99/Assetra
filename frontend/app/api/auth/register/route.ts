import { NextResponse } from "next/server";
import { hash } from "bcryptjs";
import { prisma } from "@/lib/prisma";
import { createSession } from "@/lib/auth-session";
import { trackUserActivity } from "@/lib/activity";

// 型別：前端送來的資料「可能」長什麼樣
type RegisterPayload = {
  email?: unknown;
  password?: unknown;
};

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export async function POST(request: Request) {
  // Step 1：解析 request body
  let body: RegisterPayload;
  try {
    body = (await request.json()) as RegisterPayload;
  } catch {
    return NextResponse.json({ error: "Invalid JSON body." }, { status: 400 });
  }

  // Step 2：取值＋正規化
  const email = typeof body.email === "string" ? body.email.trim().toLowerCase() : "";
  const password = typeof body.password === "string" ? body.password : "";

  // Step 3：驗證輸入
  if (!email || !password) {
    return NextResponse.json(
      { error: "請輸入信箱與密碼。" },
      { status: 400 }
    );
  }

  if (!EMAIL_REGEX.test(email)) {
    return NextResponse.json(
      { error: "請輸入有效的信箱格式。" },
      { status: 400 }
    );
  }

  if (password.length < 6) {
    return NextResponse.json(
      { error: "密碼至少需要 6 個字元。" },
      { status: 400 }
    );
  }

  // Step 4：檢查 email 是否已被註冊
  const existing = await prisma.user.findUnique({
    where: { email },
  });
  if (existing) {
    return NextResponse.json(
      { error: "此信箱已註冊，請直接登入或使用其他信箱。" },
      { status: 409 }
    );
  }

  // Step 5：雜湊密碼
  const passwordHash = await hash(password, 10);
  
  // Step 6：寫入 DB
  const user = await prisma.user.create({
    data: {
      email,
      passwordHash, // 只存 hash，永遠不存明文密碼
    },
  });

  // Step 7：註冊完直接登入
  await createSession(user.id); // 發房卡：產生 token → 存 Session 表 → 設 httpOnly cookie
  await trackUserActivity(user.id, "REGISTER"); // 記錄事件，之後可以算註冊數、留存率

  // Step 8：回傳最少必要資料
  return NextResponse.json({
    data: {
      id: user.id,
      username: user.username,
      email: user.email,
    },
  });
}
