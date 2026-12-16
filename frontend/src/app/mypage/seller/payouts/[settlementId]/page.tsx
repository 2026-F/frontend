'use client';

import axios from 'axios';
import { useCallback, useState, type FormEvent } from 'react';
import {
  fetchMySellerPayouts,
  fetchSettlement,
  fetchShipment,
  saveShipmentTracking,
  type MemberRequest,
} from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { isCurrentMemberSession, type MemberSession } from '@/lib/memberSession';
import { useMyResource } from '@/lib/useMyResource';
import type { Shipment } from '@/types';
import { buyerOrderFailure, OrderNotice, OrderPage } from '../../../orders/OrderView';

const fieldClass = 'mt-1 block min-h-11 w-full rounded-lg border border-[#d9dcd2] px-3';

export default function ShipmentPage({ params }: { params: { settlementId: string } }) {
  const settlementId = Number(params.settlementId);
  const role = useAuth((state) => state.member?.role);

  return (
    <OrderPage title="발송 상세" back={{ href: '/mypage/seller/payouts', label: '지급 내역' }}>
      {(session) => {
        if (role !== 'CONSIGNOR') {
          return <OrderNotice failure={{ message: '판매자만 이용할 수 있는 화면입니다.' }} />;
        }
        if (!/^[1-9]\d*$/.test(params.settlementId) || !Number.isSafeInteger(settlementId)) {
          return <OrderNotice failure={{ message: '올바른 정산 번호가 아닙니다.' }} />;
        }
        return <ShipmentDetail key={settlementId} session={session} settlementId={settlementId} />;
      }}
    </OrderPage>
  );
}

function ShipmentDetail({ session, settlementId }: { session: MemberSession; settlementId: number }) {
  const load = useCallback(async (request: MemberRequest) => {
    const payouts = await fetchMySellerPayouts(request.accessToken, request.signal);
    if (!payouts.payouts.some((payout) => payout.settlementId === settlementId)) {
      return { status: 'unavailable' } as const;
    }

    const order = await fetchSettlement(settlementId, request);
    if (order.paymentStatus !== 'PAID') return { status: 'unpaid' } as const;

    try {
      const shipment = await fetchShipment(settlementId, request);
      return { status: 'ready', shipment } as const;
    } catch (error) {
      if (axios.isAxiosError(error) && error.response?.status === 404 &&
          error.response.data?.code === 'SHIPMENT_NOT_FOUND') {
        return { status: 'missingAddress' } as const;
      }
      throw error;
    }
  }, [settlementId]);

  const { result, reload } = useMyResource(session, load);
  if (result.status === 'loading') return <p role="status">발송 정보를 불러오는 중…</p>;
  if (result.status === 'failure') {
    return <OrderNotice failure={buyerOrderFailure(result.error, '발송 정보를 불러오지 못했습니다.')} onRetry={reload} />;
  }

  const { data } = result;
  if (data.status === 'unavailable') {
    return <OrderNotice failure={{ message: '본인의 지급 내역에 반영된 정산만 확인할 수 있습니다.' }} />;
  }
  if (data.status === 'unpaid') return <p>구매자의 결제 완료를 기다리고 있습니다.</p>;
  if (data.status === 'missingAddress') {
    return (
      <div className="space-y-3">
        <p>구매자의 배송지 입력을 기다리고 있습니다.</p>
        <button type="button" onClick={reload} className="min-h-11 text-sm font-bold underline">
          다시 확인
        </button>
      </div>
    );
  }

  return <TrackingForm session={session} initialShipment={data.shipment} />;
}

function TrackingForm({ session, initialShipment }: { session: MemberSession; initialShipment: Shipment }) {
  const [shipment, setShipment] = useState(initialShipment);
  const [carrier, setCarrier] = useState(initialShipment.carrier ?? '');
  const [trackingNumber, setTrackingNumber] = useState(initialShipment.trackingNumber ?? '');
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');
  const delivered = shipment.status === 'DELIVERED';
  const shipped = shipment.status === 'SHIPPED';

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (saving || delivered || !isCurrentMemberSession(session)) return;
    const tracking = { carrier: carrier.trim(), trackingNumber: trackingNumber.trim() };
    setError('');
    setNotice('');

    if (!tracking.carrier || tracking.carrier.length > 30 || !/^[A-Za-z0-9-]{8,30}$/.test(tracking.trackingNumber)) {
      setError('택배사는 1~30자, 운송장 번호는 영문·숫자·하이픈으로 8~30자를 입력해 주세요.');
      return;
    }

    setSaving(true);
    try {
      const updated = await saveShipmentTracking(shipment.settlementId, tracking, {
        accessToken: session.accessToken,
        signal: new AbortController().signal,
      });
      if (!isCurrentMemberSession(session)) return;
      setShipment(updated);
      setCarrier(updated.carrier ?? '');
      setTrackingNumber(updated.trackingNumber ?? '');
      setNotice(shipped ? '운송장을 수정했습니다.' : '운송장을 등록했습니다.');
    } catch (cause) {
      if (isCurrentMemberSession(session)) {
        setError(buyerOrderFailure(cause, '운송장을 저장하지 못했습니다.').message);
      }
    } finally {
      if (isCurrentMemberSession(session)) setSaving(false);
    }
  }

  return (
    <section className="space-y-5 text-sm">
      <div className="rounded-xl bg-[#f7f8f4] p-4">
        <p className="font-bold">{delivered ? '수령 완료' : shipped ? '발송 완료' : '발송 대기'}</p>
        <p className="mt-2">{shipment.recipientName}: {shipment.recipientPhone}</p>
        <p>{shipment.zipCode} {shipment.address} {shipment.addressDetail}</p>
        {shipment.requestMemo && <p className="mt-2">배송 메모: {shipment.requestMemo}</p>}
      </div>
      <form onSubmit={save}>
        <fieldset disabled={saving || delivered} className="space-y-4">
          <label className="block font-semibold">
            택배사
            <input className={fieldClass} value={carrier} maxLength={30} required onChange={(event) => setCarrier(event.target.value)} />
          </label>
          <label className="block font-semibold">
            운송장 번호
            <input
              className={fieldClass}
              value={trackingNumber}
              maxLength={30}
              required
              onChange={(event) => setTrackingNumber(event.target.value)}
            />
          </label>
          {!delivered && (
            <button type="submit" className="min-h-11 w-full rounded-xl bg-[#a8ff00] font-bold disabled:opacity-50">
              {saving ? '저장 중…' : shipped ? '운송장 수정' : '운송장 등록'}
            </button>
          )}
        </fieldset>
        {notice && <p role="status" className="mt-3">{notice}</p>}
        {error && <p role="alert" className="mt-3 text-red-700">{error}</p>}
      </form>
    </section>
  );
}
