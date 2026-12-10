import { AuthProvider } from "@refinedev/core";
import { supabaseClient } from "./supabase-client";
import { useAuthStore } from "../stores/authStore";
import { IProfile } from "../interface";

const authProvider: AuthProvider = {
  login: async ({ email, password }) => {
    // sign in with oauth
    try {
      // sign in with email and password
      const { data, error } = await supabaseClient.auth.signInWithPassword({
        email,
        password,
      });

      if (error) {
        return {
          success: false,
          error,
        };
      }

      if (data?.user) {
        // 检查 MFA 状态 (AAL级别)。查询失败时不放行（fail closed），提示重试。
        const { data: aal, error: aalError } =
          await supabaseClient.auth.mfa.getAuthenticatorAssuranceLevel();

        if (aalError) {
          return {
            success: false,
            error: {
              name: "mfa_check_failed",
              message: "MFA status could not be verified. Please retry.",
            },
          };
        }

        // 如果 nextLevel 是 aal2 (启用了MFA)，但当前只是 aal1 (刚通过密码)，则拦截跳转
        if (aal?.nextLevel === "aal2" && aal?.currentLevel === "aal1") {
          return {
            success: true,
            redirectTo: "/mfa-verify", // 重定向到输入验证码页面
          };
        }

        // 登录成功，查询 profiles 表获取角色
        const { data: profile, error: profileError } = await supabaseClient
          .from("profiles")
          .select("*")
          .eq("id", data.user.id)
          .single<IProfile>();

        if (profileError || !profile) {
          // 没有档案等于没有权限：不写入缓存，也不进入系统
          useAuthStore.getState().clearAuth();
          return {
            success: false,
            error: {
              name: "profile_unavailable",
              message: "No profile is linked to this account.",
            },
          };
        }

        // 保存到全局 Zustand
        useAuthStore.getState().setAuth(profile);

        const role = profile?.role;
        let redirectTo;

        // 2. 预判跳转路径
        if (role === "front_desk") redirectTo = "/sales/create";
        else if (role === "technician") redirectTo = "/repairs";
        else if (role === "partner") redirectTo = "/quote";
        else if (role === "admin") redirectTo = "/";

        return {
          success: true,
          redirectTo: redirectTo,
        };
      }
    } catch (error: any) {
      return {
        success: false,
        error,
      };
    }

    return {
      success: false,
      error: {
        message: "Login failed",
        name: "Invalid email or password",
      },
    };
  },
  register: async ({ email, password, full_name, redirectPath }) => {
    try {
      // 不传 role：角色必须由服务端/管理员流程决定，不能让客户端元数据提权（A01）。
      // 服务端当前仍会从元数据取值，收紧动作见 supabase/proposals 里的 A01 提案。
      const { data, error } = await supabaseClient.auth.signUp({
        email,
        password,
        options: {
          data: {
            full_name,
          },
        },
      });

      if (error) {
        return {
          success: false,
          error,
        };
      }

      if (data) {
        return {
          success: true,
          redirectTo: redirectPath,
        };
      }
    } catch (error: any) {
      return {
        success: false,
        error,
      };
    }

    return {
      success: false,
      error: {
        message: "Register failed",
        name: "Invalid email or password",
      },
    };
  },
  forgotPassword: async ({ email }) => {
    try {
      const { data, error } = await supabaseClient.auth.resetPasswordForEmail(
        email,
        {
          redirectTo: `${window.location.origin}/update-password`,
        },
      );

      if (error) {
        return {
          success: false,
          error,
        };
      }

      if (data) {
        return {
          success: true,
        };
      }
    } catch (error: any) {
      return {
        success: false,
        error,
      };
    }

    return {
      success: false,
      error: {
        message: "Forgot password failed",
        name: "Invalid email",
      },
    };
  },
  updatePassword: async ({ password }) => {
    try {
      const { data, error } = await supabaseClient.auth.updateUser({
        password,
      });

      if (error) {
        return {
          success: false,
          error,
        };
      }

      if (data) {
        return {
          success: true,
          redirectTo: "/",
        };
      }
    } catch (error: any) {
      return {
        success: false,
        error,
      };
    }
    return {
      success: false,
      error: {
        message: "Update password failed",
        name: "Invalid password",
      },
    };
  },
  logout: async () => {
    const { error } = await supabaseClient.auth.signOut();

    // 无论远端是否报错，本地会话与角色缓存都必须清空
    useAuthStore.getState().clearAuth();

    if (error) {
      return {
        success: false,
        error,
      };
    }

    return {
      success: true,
      redirectTo: "/",
    };
  },
  onError: async (error) => {
    console.error(error);
    return { error };
  },
  check: async () => {
    try {
      const { data } = await supabaseClient.auth.getSession();
      const { session } = data;

      // 🛑 情况 A: Cookie 被删或失效
      if (!session) {
        // 强制清理 Zustand，确保 UI 状态一致
        useAuthStore.getState().clearAuth();
        return {
          authenticated: false,
          error: {
            message: "Check failed",
            name: "Session not found",
          },
          logout: true,
          redirectTo: "/login",
        };
      }

      // 🔥 再次验证会话的 MFA 级别，防止用户手动绕过路由。
      // 查询失败时 fail closed：不允许在无法确认保证级别的情况下继续。
      const { data: aal, error: aalError } =
        await supabaseClient.auth.mfa.getAuthenticatorAssuranceLevel();
      if (aalError) {
        return {
          authenticated: false,
          logout: false,
          redirectTo: "/login",
          error: {
            name: "mfa_check_failed",
            message: "MFA status could not be verified. Please sign in again.",
          },
        };
      }
      if (aal?.nextLevel === "aal2" && aal?.currentLevel === "aal1") {
        return {
          authenticated: false,
          logout: false, // 不要登出！只拦截。因为他们正在等待输入验证码。
          redirectTo: "/mfa-verify",
        };
      }

      // ✅ 情况 B: Cookie 存在 (Session 有效)
      // 每次校验都重新读取档案：角色被调整、账号被停用/删除后立即生效，
      // 且缓存不会跨用户复用（A09/A10 一致性）。
      const { data: profile, error: profileError } = await supabaseClient
        .from("profiles")
        .select("*")
        .eq("id", session.user.id)
        .single<IProfile>();

      if (profileError || !profile) {
        useAuthStore.getState().clearAuth();
        return {
          authenticated: false,
          redirectTo: "/login",
          logout: true,
        };
      }

      const cached = useAuthStore.getState().user;
      if (
        !cached ||
        cached.id !== profile.id ||
        cached.role !== profile.role ||
        cached.full_name !== profile.full_name ||
        cached.email !== profile.email
      ) {
        useAuthStore.getState().setAuth(profile);
      }
    } catch (error: any) {
      useAuthStore.getState().clearAuth();
      return {
        authenticated: false,
        error: error || {
          message: "Check failed",
          name: "Not authenticated",
        },
        logout: true,
        redirectTo: "/login",
      };
    }

    return {
      authenticated: true,
    };
  },
  getPermissions: async () => {
    const user = useAuthStore.getState().user;
    if (user) return user;

    return null;
  },
  getIdentity: async () => {
    // 可以直接从 store 取，非常快
    const user = useAuthStore.getState().user;
    if (user) return user;

    const { data } = await supabaseClient.auth.getUser();

    if (data?.user) {
      const { data: profile } = await supabaseClient
        .from("profiles")
        .select("*")
        .eq("id", data.user.id)
        .single<IProfile>();

      // 保存到全局 Zustand
      useAuthStore.getState().setAuth(profile!);

      return profile;
    }

    return null;
  },
};

export default authProvider;
