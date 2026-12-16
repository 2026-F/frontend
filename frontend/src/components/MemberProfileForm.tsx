'use client';

import axios from 'axios';
import Link from 'next/link';
import { useEffect, useRef, useState } from 'react';
import type { FormEvent } from 'react';
import { errorMessage, fetchMember, updateMember } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { isCurrentMemberSession } from '@/lib/memberSession';
import type { Member } from '@/types';

const fields = {
  name: { label: '이름', maxLength: 50, autocomplete: 'name' },
  nickname: { label: '닉네임', maxLength: 20, autocomplete: 'nickname' },
} as const;
type ProfileField = keyof typeof fields;

const inputClass =
  'mt-2 h-12 w-full rounded-[8px] border border-[#dfe0da] bg-white px-3 text-[14px] outline-none focus:border-[#171717] disabled:bg-[#f7f8f4] disabled:text-[#73756f]';
const labelClass = 'block text-[13px] font-semibold';

export default function MemberProfileForm({
  memberId,
  accessToken,
}: {
  memberId: number;
  accessToken: string;
}) {
  const [profile, setProfile] = useState<Member | null>(null);
  const [draft, setDraft] = useState('');
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [loadAttempt, setLoadAttempt] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [fieldError, setFieldError] = useState<string | null>(null);
  const [needsLogin, setNeedsLogin] = useState(false);
  const [saved, setSaved] = useState<ProfileField | null>(null);
  const [editing, setEditing] = useState<ProfileField | null>(null);
  const requestPending = useRef(false);

  useEffect(() => {
    let active = true;
    setLoading(true);
    setProfile(null);
    setError(null);
    setNeedsLogin(false);
    setSaved(null);
    setFieldError(null);

    const isCurrentSession = () => active && isCurrentMemberSession({ memberId, accessToken });
    fetchMember(memberId, accessToken)
      .then((latest) => {
        if (isCurrentSession()) setProfile(latest);
      })
      .catch((cause: unknown) => {
        if (!isCurrentSession()) return;
        const status = axios.isAxiosError(cause) ? cause.response?.status : undefined;
        setNeedsLogin(status === 401);
        setError(
          status === 401
            ? '로그인이 만료되었습니다. 다시 로그인해 주세요.'
            : status === 403
              ? '본인 정보만 확인할 수 있습니다.'
              : errorMessage(cause, '회원정보를 불러오지 못했습니다. 다시 시도해 주세요.'),
        );
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [memberId, accessToken, loadAttempt]);

  async function saveField(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!editing || !profile || needsLogin || requestPending.current) return;
    const { label, maxLength } = fields[editing];
    const value = draft.trim();
    setSaved(null);
    setError(null);
    setFieldError(null);
    if (!value || value.length > maxLength) {
      setFieldError(`${label}은 앞뒤 공백을 제외하고 1~${maxLength}자로 입력해 주세요.`);
      return;
    }

    const isCurrentSession = () => isCurrentMemberSession({ memberId, accessToken });
    if (!isCurrentSession()) return;
    requestPending.current = true;
    setSaving(true);
    try {
      const updated = await updateMember(memberId, { [editing]: value }, accessToken);
      if (!isCurrentSession()) return;
      useAuth.getState().setAuth(accessToken, updated);
      setProfile(updated);
      setSaved(editing);
      setEditing(null);
    } catch (cause) {
      if (!isCurrentSession()) return;
      const status = axios.isAxiosError(cause) ? cause.response?.status : undefined;
      setNeedsLogin(status === 401);
      setError(
        status === 401
          ? '로그인이 만료되었습니다. 다시 로그인해 주세요.'
          : status === 403
            ? '본인 정보만 수정할 수 있습니다.'
            : errorMessage(cause, `${label} 저장에 실패했습니다. 다시 시도해 주세요.`),
      );
    } finally {
      requestPending.current = false;
      setSaving(false);
    }
  }

  return (
    <div className="mt-8">
      {loading && (
        <p role="status" className="rounded-[12px] bg-[#f7f8f4] p-4 text-[13px] text-[#73756f]">
          회원정보를 불러오는 중...
        </p>
      )}
      {!profile && !loading && (
        <div className="rounded-[12px] border border-[#dfe0da] p-4">
          {error && (
            <p role="alert" className="text-[13px] text-[#c13b32]">
              {error}
            </p>
          )}
          {needsLogin ? (
            <Link
              href="/login"
              className="mt-3 inline-flex min-h-11 items-center text-[13px] font-bold underline"
            >
              다시 로그인
            </Link>
          ) : (
            <button
              type="button"
              onClick={() => setLoadAttempt((value) => value + 1)}
              className="mt-3 min-h-11 text-[13px] font-bold underline"
            >
              다시 불러오기
            </button>
          )}
        </div>
      )}

      {profile && (
        <section aria-labelledby="profile-name-heading">
          <h2 id="profile-name-heading" className="text-[17px] font-bold">
            기본 정보
          </h2>
          {(Object.keys(fields) as ProfileField[]).map((field) => {
            const { label, maxLength, autocomplete } = fields[field];
            const inputId = `member-${field}`;
            if (editing !== field) {
              return (
                <div key={field} className="mt-5">
                  <p className={labelClass}>{label}</p>
                  <div className="mt-2 flex min-h-12 items-center justify-between gap-4">
                    <p className="min-w-0 break-words text-[14px]">{profile[field] || '미설정'}</p>
                    <button
                      type="button"
                      aria-label={`${label} 수정`}
                      disabled={saving || needsLogin}
                      onClick={() => {
                        setDraft(profile[field] ?? '');
                        setFieldError(null);
                        setError(null);
                        setSaved(null);
                        setEditing(field);
                      }}
                      className="h-10 shrink-0 rounded-[8px] border border-[#dfe0da] px-4 text-[13px] font-bold"
                    >
                      수정
                    </button>
                  </div>
                </div>
              );
            }

            return (
              <form key={field} onSubmit={saveField} aria-label={`${label} 수정`} aria-busy={saving} className="mt-5">
                <label htmlFor={inputId} className={labelClass}>{label}</label>
                <input
                  id={inputId}
                  name={field}
                  autoComplete={autocomplete}
                  maxLength={maxLength}
                  value={draft}
                  onChange={(event) => {
                    setDraft(event.target.value);
                    setFieldError(null);
                  }}
                  disabled={saving}
                  aria-invalid={Boolean(fieldError)}
                  aria-describedby={fieldError ? `${inputId}-error` : undefined}
                  className={inputClass}
                />
                {fieldError && (
                  <p id={`${inputId}-error`} role="alert" className="mt-2 text-xs text-[#c13b32]">
                    {fieldError}
                  </p>
                )}
                <div className="mt-4 flex gap-2">
                  <button
                    type="button"
                    disabled={saving}
                    onClick={() => {
                      setError(null);
                      setEditing(null);
                    }}
                    className="h-12 flex-1 rounded-[8px] border border-[#dfe0da] text-[13px] font-bold disabled:opacity-50"
                  >
                    취소
                  </button>
                  <button
                    type="submit"
                    disabled={saving || needsLogin}
                    className="h-12 flex-1 rounded-[8px] bg-[#a8ff00] text-[13px] font-bold disabled:opacity-50"
                  >
                    {saving ? '저장 중…' : '저장'}
                  </button>
                </div>
              </form>
            );
          })}
          {saved && <p role="status" className="mt-3 text-sm text-[#437020]">{fields[saved].label} 저장을 완료했습니다.</p>}
          {error && <p role="alert" className="mt-3 text-sm text-[#c13b32]">{error}</p>}
          {needsLogin && <Link href="/login" className="mt-2 inline-block text-sm underline">다시 로그인</Link>}
          <div className="mt-5">
            <label htmlFor="member-email" className={labelClass}>이메일</label>
            <input id="member-email" type="email" value={profile.email} readOnly className={inputClass} />
          </div>
          <div className="mt-5 rounded-xl bg-[#f7f8f4] p-4 text-sm">
            <p>수령인 연락처와 배송지는 주문별로 관리합니다.</p>
            <Link href="/mypage/orders" className="mt-2 inline-flex min-h-11 items-center font-bold underline">
              주문 및 배송 현황
            </Link>
          </div>
        </section>
      )}
    </div>
  );
}
