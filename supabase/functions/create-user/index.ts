// =============================================================================
// create-user · 员工/伙伴账号创建（管理员专用）
//
// 部署：supabase functions deploy create-user --project-ref <ref>
// 环境变量（supabase secrets set）：
//   RESEND_API   —— Resend API Key（可选；缺失时只建号不发邮件）
//   LOGIN_URL    —— 登录页地址（可选；用于邮件里的“登录”按钮）
//   其它 SUPABASE_* 由平台自动注入。
//
// 安全边界（重要）：
//   - 只接受**已登录**请求，并校验调用者在 profiles.role = 'admin'；
//   - 角色只能取白名单值，不能由客户端任意指定；
//   - 建号成功后显式写入 profiles.role，不依赖触发器对客户端元数据的信任；
//   - 不回显密码，不记录密码/邮箱全文到日志；
//   - 邮件发送失败**不**回滚账号（否则重试会撞“邮箱已存在”），
//     而是返回 email_sent=false，由界面提示“请把密码安全地交给员工”。
// =============================================================================
import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "jsr:@supabase/supabase-js@2";

const ALLOWED_ROLES = ["admin", "technician", "front_desk", "partner"] as const;
type AllowedRole = (typeof ALLOWED_ROLES)[number];

const CORS_HEADERS: Record<string, string> = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

const json = (body: unknown, status = 200): Response =>
  new Response(JSON.stringify(body), {
    status,
    headers: { ...CORS_HEADERS, "Content-Type": "application/json" },
  });

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

interface CreateUserPayload {
  email?: unknown;
  password?: unknown;
  full_name?: unknown;
  role?: unknown;
}

const validate = (
  payload: CreateUserPayload | null,
): { ok: true; value: { email: string; password: string; fullName: string; role: AllowedRole } } | { ok: false; code: string; message: string } => {
  if (!payload || typeof payload !== "object") {
    return { ok: false, code: "INVALID_INPUT", message: "richiesta non valida" };
  }
  const email = typeof payload.email === "string" ? payload.email.trim().toLowerCase() : "";
  const password = typeof payload.password === "string" ? payload.password : "";
  const fullName = typeof payload.full_name === "string" ? payload.full_name.trim() : "";
  const role = typeof payload.role === "string" ? payload.role : "";

  if (!EMAIL_RE.test(email) || email.length > 254) {
    return { ok: false, code: "INVALID_EMAIL", message: "email non valida" };
  }
  if (password.length < 8 || password.length > 72 || !/[A-Za-z]/.test(password) || !/\d/.test(password)) {
    return {
      ok: false,
      code: "WEAK_PASSWORD",
      message: "la password deve avere 8-72 caratteri, almeno una lettera e un numero",
    };
  }
  if (fullName.length < 1 || fullName.length > 120) {
    return { ok: false, code: "INVALID_NAME", message: "nome non valido" };
  }
  if (!ALLOWED_ROLES.includes(role as AllowedRole)) {
    return { ok: false, code: "INVALID_ROLE", message: "ruolo non consentito" };
  }
  return { ok: true, value: { email, password, fullName, role: role as AllowedRole } };
};

const buildEmailHtml = (opts: {
  fullName: string;
  email: string;
  password: string;
  role: AllowedRole;
  loginUrl: string;
}): string => `
<div style="background-color:#f0f2f5;padding:40px 10px;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Arial,sans-serif;">
  <div style="max-width:600px;margin:0 auto;background:#ffffff;border-radius:8px;overflow:hidden;box-shadow:0 4px 12px rgba(0,0,0,.08);">
    <div style="height:4px;background:linear-gradient(90deg,#1677ff 0%,#69b1ff 100%);"></div>
    <div style="padding:32px;">
      <h2 style="margin:0;color:#1f1f1f;font-size:24px;font-weight:600;">Benvenuto in Luna Tech</h2>
      <p style="color:#8c8c8c;margin:4px 0 24px;font-size:14px;">Il portale gestionale professionale</p>
      <p style="font-size:16px;color:#595959;line-height:1.6;">
        Ciao <strong>${opts.fullName}</strong>, il tuo account è stato configurato. Accedi e cambia la password al primo accesso.
      </p>
      <div style="background:#fafafa;border:1px dashed #d9d9d9;border-radius:12px;padding:24px;margin:24px 0;text-align:center;">
        <div style="color:#8c8c8c;font-size:13px;text-transform:uppercase;letter-spacing:1px;">Email</div>
        <div style="color:#262626;font-size:18px;font-weight:500;">${opts.email}</div>
        <div style="margin-top:16px;color:#8c8c8c;font-size:13px;text-transform:uppercase;letter-spacing:1px;">Password</div>
        <div style="margin-top:8px;">
          <span style="display:inline-block;background:#e6f4ff;color:#1677ff;border:1px solid #91caff;padding:8px 24px;border-radius:6px;font-family:'Courier New',monospace;font-size:22px;font-weight:bold;letter-spacing:2px;">${opts.password}</span>
        </div>
        <div style="margin-top:16px;">
          <span style="display:inline-block;padding:2px 8px;background:#f0f0f0;border-radius:4px;font-size:12px;color:#595959;">Ruolo: ${opts.role}</span>
        </div>
      </div>
      <div style="text-align:center;">
        <a href="${opts.loginUrl}" style="display:inline-block;padding:12px 40px;background:#1677ff;color:#ffffff;text-decoration:none;border-radius:6px;font-weight:600;font-size:16px;">Accedi al Portale</a>
      </div>
      <p style="margin-top:32px;padding-top:16px;border-top:1px solid #f0f0f0;font-size:12px;color:#bfbfbf;text-align:center;line-height:1.5;">
        Notifica automatica di <strong>Luna Tech ERP</strong>. Se non hai richiesto questo account, contatta il supporto.
      </p>
    </div>
  </div>
</div>`;

Deno.serve(async (req: Request): Promise<Response> => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: CORS_HEADERS });
  if (req.method !== "POST") return json({ code: "METHOD_NOT_ALLOWED" }, 405);

  const supabaseUrl = Deno.env.get("SUPABASE_URL") ?? "";
  const anonKey = Deno.env.get("SUPABASE_ANON_KEY") ?? "";
  const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "";
  if (!supabaseUrl || !anonKey || !serviceKey) {
    return json({ code: "SERVER_MISCONFIGURED" }, 500);
  }

  const authHeader = req.headers.get("Authorization") ?? "";
  if (!authHeader.startsWith("Bearer ")) {
    return json({ code: "UNAUTHORIZED" }, 401);
  }

  try {
    // 1) 校验调用者身份（用户令牌，不是 service key）
    const callerClient = createClient(supabaseUrl, anonKey, {
      auth: { persistSession: false, autoRefreshToken: false },
      global: { headers: { Authorization: authHeader } },
    });
    const { data: callerData, error: callerError } = await callerClient.auth.getUser();
    const caller = callerData?.user;
    if (callerError || !caller) {
      return json({ code: "UNAUTHORIZED" }, 401);
    }

    const admin = createClient(supabaseUrl, serviceKey, {
      auth: { persistSession: false, autoRefreshToken: false },
    });

    // 2) 只有管理员能建号（服务端判定，不信任前端）
    const { data: callerProfile, error: profileReadError } = await admin
      .from("profiles")
      .select("role")
      .eq("id", caller.id)
      .maybeSingle();
    if (profileReadError) {
      return json({ code: "FORBIDDEN" }, 403);
    }
    if (callerProfile?.role !== "admin") {
      return json({ code: "FORBIDDEN" }, 403);
    }

    // 3) 参数校验
    const payload = (await req.json().catch(() => null)) as CreateUserPayload | null;
    const parsed = validate(payload);
    if (!parsed.ok) {
      return json({ code: parsed.code, message: parsed.message }, 400);
    }
    const { email, password, fullName, role } = parsed.value;

    // 4) 建号（邮箱由外部邮件服务通知，因此这里直接确认）
    const { data: created, error: createError } = await admin.auth.admin.createUser({
      email,
      password,
      email_confirm: true,
      user_metadata: { full_name: fullName, role },
    });
    if (createError || !created?.user) {
      const duplicate = /already|registered|exists/i.test(createError?.message ?? "");
      return json(
        {
          code: duplicate ? "EMAIL_EXISTS" : "CREATE_FAILED",
          message: duplicate ? "email già registrata" : "creazione utente non riuscita",
        },
        duplicate ? 409 : 400,
      );
    }

    // 5) 档案以服务端写入为准（不依赖触发器信任客户端元数据）
    const { error: profileWriteError } = await admin
      .from("profiles")
      .upsert({ id: created.user.id, email, full_name: fullName, role }, { onConflict: "id" });
    if (profileWriteError) {
      // 回滚账号，避免留下没有档案的登录凭据
      await admin.auth.admin.deleteUser(created.user.id);
      return json({ code: "PROFILE_FAILED" }, 500);
    }

    // 6) 欢迎邮件（可选，失败不回滚账号）
    const resendKey = Deno.env.get("RESEND_API") ?? "";
    const loginUrl = Deno.env.get("LOGIN_URL") ?? "";
    let emailSent = false;
    let emailReason: string | null = null;

    if (!resendKey || !loginUrl) {
      emailReason = "not_configured";
    } else {
      try {
        const res = await fetch("https://api.resend.com/emails", {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${resendKey}`,
          },
          body: JSON.stringify({
            from: "Luna Tech <noreply@info.lunariparazione.com>",
            to: [email],
            subject: "Benvenuto in Luna Tech!",
            html: buildEmailHtml({ fullName, email, password, role, loginUrl }),
          }),
        });
        emailSent = res.ok;
        if (!res.ok) emailReason = "send_failed";
      } catch {
        emailReason = "send_failed";
      }
    }

    return json(
      { success: true, user_id: created.user.id, email_sent: emailSent, email_reason: emailReason },
      200,
    );
  } catch {
    // 不回显内部细节（可能含邮箱）
    return json({ code: "UNEXPECTED", message: "errore imprevisto" }, 500);
  }
});
