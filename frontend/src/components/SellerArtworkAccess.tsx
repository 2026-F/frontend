'use client';

import Link from 'next/link';
import { useEffect, useState, type ReactNode } from 'react';
import { useAuth } from '@/lib/auth';

export type SellerAccount = { memberId: number; accessToken: string };

export default function SellerArtworkAccess({ title, children }: {
  title: string;
  children: (account: SellerAccount) => ReactNode;
}) {
  const { member, accessToken } = useAuth();
  const [ready, setReady] = useState(false);
  useEffect(() => setReady(true), []);
  if (!ready) return null;
  return (
    <div className="min-h-screen bg-white px-5 pb-10 pt-6 text-copy-primary">
      <Link href="/mypage" className="inline-flex min-h-11 items-center text-[13px] font-semibold text-copy-secondary">‹ 마이페이지</Link>
      <h1 className="mt-3 text-[24px] font-extrabold">{title}</h1>
      {!member || !accessToken ? (
        <div className="mt-8 space-y-3">
          <p role="alert">판매자 계정으로 로그인해 주세요.</p>
          <Link href="/login" className="btn-primary">로그인</Link>
        </div>
      ) : member.role !== 'CONSIGNOR' ? (
        <p role="alert" className="mt-8 text-sm">판매자만 이용할 수 있는 화면입니다.</p>
      ) : (
        <div key={`${member.id}:${accessToken}`}>
          {children({ memberId: member.id, accessToken })}
        </div>
      )}
    </div>
  );
}
