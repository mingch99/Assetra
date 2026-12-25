import { NextResponse } from "next/server";
import { compare } from "bcryptjs";
import { prisma } from "@/lib/prisma";
import { createSession } from "@/lib/auth-session";
import { trackUserActivity } from "@/lib/activity";

type LoginPayload = {
  email?: unknown;
  password?: unknown;
};

export async function POST(request: Request) {
  // Step 1：解析 body
  let body: LoginPayload;
  try {
    body = (await request.json()) as LoginPayload;
  } catch {
    return NextResponse.json({ error: "Invalid JSON body." }, { status: 400 });
  }

  // Step 2：取值＋正規化
  const email = typeof body.email === "string" ? body.email.trim().toLowerCase() : "";
  const password = typeof body.password === "string" ? body.password : "";

  // Step 3：基本驗證
  if (!email || !password) {
    return NextResponse.json(
      { error: "請輸入信箱與密碼。" },
      { status: 400 }
    );
  }

  // Step 4：用 email 找使用者
  const user = await prisma.user.findUnique({
    where: { email },
  });
  if (!user) {
    return NextResponse.json({ error: "信箱或密碼錯誤。" }, { status: 401 });
  }

  // Step 5：驗證密碼
  const isValidPassword = await compare(password, user.passwordHash);
  if (!isValidPassword) {
    return NextResponse.json({ error: "信箱或密碼錯誤。" }, { status: 401 });
  }

  // Step 6：更新最後登入時間
  // 用途：活躍度分析，或「X 天沒登入就清掉」之類的規則
  await prisma.user.update({
    where: { id: user.id },
    data: { lastLoginAt: new Date() },
  });

  // Step 7：發房卡
  await createSession(user.id);
  await trackUserActivity(user.id, "LOGIN");

  // Step 8：回傳最少必要資料
  return NextResponse.json({
    data: {
      id: user.id,
      username: user.username,
      email: user.email,
    },
  });
}
