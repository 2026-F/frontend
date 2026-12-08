"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import Button from "@/components/Button";
import FormField from "@/components/FormField";
import { errorMessage, login, signUp } from "@/lib/api";
import { useAuth } from "@/lib/auth";

const PASSWORD_LENGTH_MESSAGE = "비밀번호는 8~64자로 입력해 주세요.";
// 백엔드 Member.MAX_NICKNAME_LENGTH와 같은 값. 넘으면 서버가 요청을 거절한다.
const NICKNAME_MAX_LENGTH = 20;

function hasValidPasswordLength(password: string) {
  return password.length >= 8 && password.length <= 64;
}

// 주소: /signup
export default function SignUpPage() {
  const router = useRouter();
  const setAuth = useAuth((s) => s.setAuth);

  const [name, setName] = useState("");
  const [nickname, setNickname] = useState(""); // 선택 입력. 비워 두면 서버가 랜덤으로 만든다
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<{ message: string; field?: "password" } | null>(null);
  const [loading, setLoading] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    // 백엔드 SignUpRequest는 비밀번호를 8~64자로 검사하는데,
    // 검사에 걸리면 친절한 메시지 대신 500 에러가 와버림.
    // 그래서 요청 보내기 전에 프론트에서 먼저 같은 규칙으로 검사
    if (!hasValidPasswordLength(password)) {
      setError({ message: PASSWORD_LENGTH_MESSAGE, field: "password" });
      return; // 요청을 보내지 않고 여기서 끝
    }

    setLoading(true);
    try {
      // 1) 회원가입 → 가입된 회원 정보(이름 포함)를 돌려받음
      const member = await signUp(email, password, name, nickname);

      // 2) 회원가입 API는 토큰을 안 주니까, 방금 입력한 정보로 바로 로그인
      //    → 사용자가 가입 후 로그인 화면에서 또 입력할 필요가 없음
      const { accessToken } = await login(email, password);

      // 3) 이름은 1)에서 이미 받았으니 회원 조회 없이 바로 로그인 상태 저장
      setAuth(accessToken, member);

      router.push("/mypage");
    } catch (err) {
      // 이미 가입된 이메일이면 "이미 가입된 이메일입니다: ..." 문구가 그대로 표시됨
      setError({ message: errorMessage(err, "회원가입에 실패했습니다. 잠시 후 다시 시도해 주세요.") });
    } finally {
      setLoading(false);
    }
  };

  const passwordInvalid = error?.field === "password";

  return (
    <div className="px-5 pb-12 pt-10 text-copy-primary">
      <h1 className="text-[24px] font-extrabold tracking-[-0.04em]">회원가입</h1>

      <form onSubmit={handleSubmit} aria-busy={loading} className="mt-8 flex flex-col gap-3">
        {/* 백엔드에서 name, email, password 모두 @NotBlank(필수)라 전부 required */}
        <FormField label="이름" required value={name} onChange={(e) => setName(e.target.value)} />
        {/* 채팅과 입찰 현황에서 실명 대신 보이는 이름. 선택이라 required가 없다 */}
        <FormField
          label="닉네임 (선택)"
          placeholder="닉네임 (비워 두면 자동으로 만들어져요)"
          maxLength={NICKNAME_MAX_LENGTH}
          value={nickname}
          onChange={(e) => setNickname(e.target.value)}
        />
        <FormField
          label="이메일"
          type="email"
          required
          value={email}
          onChange={(e) => setEmail(e.target.value)}
        />
        <FormField
          label="비밀번호"
          type="password"
          required
          placeholder="비밀번호 (8자 이상)"
          aria-invalid={passwordInvalid || undefined}
          aria-describedby={passwordInvalid ? "signup-error" : "signup-password-hint"}
          value={password}
          onChange={(e) => {
            const nextPassword = e.target.value;
            setPassword(nextPassword);
            if (passwordInvalid && hasValidPasswordLength(nextPassword)) {
              setError(null);
            }
          }}
        />
        <p id="signup-password-hint" className="sr-only">
          {PASSWORD_LENGTH_MESSAGE}
        </p>

        {error && (
          <p id="signup-error" role="alert" className="text-[12px] text-[#ff4e44]">
            {error.message}
          </p>
        )}

        <Button type="submit" disabled={loading} className="mt-2">
          {loading ? "가입 중..." : "가입하기"}
        </Button>
      </form>

      <p className="mt-6 text-center text-[13px] text-copy-secondary">
        이미 계정이 있으신가요?{" "}
        <Link href="/login" className="font-bold text-[#111111] underline">
          로그인
        </Link>
      </p>
    </div>
  );
}
