'use client';

import { useEffect, useId, useRef, useState } from 'react';
import type { ChangeEvent } from 'react';
import { completeMediaUpload, errorMessage, putArtworkMedia, requestMediaUploadUrl } from '@/lib/api';
import type { MediaType, PresignedUploadResponse } from '@/types';
import { sellerArtworkError } from '@/lib/sellerArtwork';

type Pending = { objectKey: string; mediaType: MediaType; phase: 'put' | 'complete' };
type Transfer = { file: File; presigned: PresignedUploadResponse };
type Props = { artworkId: number; memberId: number; accessToken: string; onUploaded?: () => void };

function pendingKey(key: string, objectKey: string) {
  return `${key}:${objectKey}`;
}

function readPendingRecord(key: string, artworkId: number): Pending | null {
  const raw = localStorage.getItem(key);
  if (!raw) return null;
  const value = JSON.parse(raw) as Pending;
  if (!value.objectKey?.startsWith(`artworks/${artworkId}/media/`) ||
      !['PHOTO', 'VIDEO', 'MODEL_3D'].includes(value.mediaType) ||
      !['put', 'complete'].includes(value.phase)) {
    throw new Error('저장된 업로드 정보가 올바르지 않습니다.');
  }
  return value;
}

function readPending(key: string, artworkId: number): Pending[] {
  const values = new Map<string, Pending>();
  const legacy = readPendingRecord(key, artworkId);
  if (legacy) values.set(legacy.objectKey, legacy);
  for (const storageKey of Object.keys(localStorage)) {
    if (!storageKey.startsWith(`${key}:`)) continue;
    const value = readPendingRecord(storageKey, artworkId);
    if (!value) continue;
    if (storageKey !== pendingKey(key, value.objectKey)) throw new Error('저장된 업로드 정보가 올바르지 않습니다.');
    if (values.get(value.objectKey)?.phase !== 'complete') values.set(value.objectKey, value);
  }
  return [...values.values()];
}

/** 작품별 전송과 완료 요청을 구분해 새로고침 후에도 확인된 PUT을 같은 객체 키로 완료한다. */
export default function ArtworkMediaUpload({ artworkId, memberId, accessToken, onUploaded }: Props) {
  const inputId = useId();
  const key = `artbid-media-pending:${memberId}:${artworkId}`;
  const [pending, setPending] = useState<Pending[]>([]);
  const [ready, setReady] = useState(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const transfer = useRef<Transfer | null>(null);
  const active = useRef<AbortController | null>(null);
  const saving = useRef(false);

  useEffect(() => {
    const controller = new AbortController();
    active.current = controller;
    transfer.current = null;
    setReady(false);
    try {
      setPending(readPending(key, artworkId));
      setReady(true);
    } catch {
      setError('업로드 복구 정보를 읽을 수 없습니다. 브라우저 저장소를 확인해 주세요.');
    }
    const sync = (event: StorageEvent) => {
      if (event.key === null || event.key === key || event.key.startsWith(`${key}:`)) {
        try { setPending(readPending(key, artworkId)); } catch { setReady(false); }
      }
    };
    window.addEventListener('storage', sync);
    return () => {
      controller.abort();
      window.removeEventListener('storage', sync);
    };
  }, [key, artworkId, accessToken]);

  const save = (value: Pending) => {
    localStorage.setItem(pendingKey(key, value.objectKey), JSON.stringify(value));
    setPending(readPending(key, artworkId));
  };

  const remove = (value: Pending) => {
    localStorage.removeItem(pendingKey(key, value.objectKey));
    // Old releases used a single key. Preserve any different legacy record.
    if (readPendingRecord(key, artworkId)?.objectKey === value.objectKey) localStorage.removeItem(key);
    if (transfer.current?.presigned.objectKey === value.objectKey) transfer.current = null;
  };

  const run = async (work: (signal: AbortSignal) => Promise<void>) => {
    const signal = active.current?.signal;
    if (!signal || signal.aborted || saving.current) return;
    saving.current = true;
    setBusy(true);
    setMessage(null);
    setError(null);
    try {
      // 지원되는 브라우저에서는 다른 탭의 같은 작품 업로드도 직렬화한다.
      if (navigator.locks) {
        await navigator.locks.request(key, { ifAvailable: true }, async (lock) => {
          if (!lock) throw new Error('다른 탭에서 이 작품의 업로드를 진행 중입니다.');
          await work(signal);
        });
      } else {
        await work(signal);
      }
    } catch (cause) {
      if (!signal.aborted) setError(errorMessage(cause, cause instanceof Error ? cause.message : '업로드에 실패했습니다.'));
    } finally {
      saving.current = false;
      if (!signal.aborted) {
        setBusy(false);
        try { setPending(readPending(key, artworkId)); }
        catch { setReady(false); }
      }
    }
  };

  const finish = async (value: Pending, signal: AbortSignal) => {
    try {
      await completeMediaUpload(artworkId, value.objectKey, value.mediaType, { accessToken, signal });
    } catch (cause) {
      throw new Error(sellerArtworkError(cause, '파일은 전송되었습니다. 업로드 완료 처리를 다시 시도해 주세요.'));
    }
    remove(value);
    if (!signal.aborted) {
      setPending(readPending(key, artworkId));
      setMessage('미디어 업로드가 완료되었습니다.');
      onUploaded?.();
    }
  };

  const send = async (attempt: Transfer, signal: AbortSignal) => {
    const value: Pending = { objectKey: attempt.presigned.objectKey, mediaType: attempt.presigned.mediaType, phase: 'put' };
    save(value);
    try {
      await putArtworkMedia(attempt.presigned, attempt.file, signal);
    } catch {
      throw new Error('파일 전송에 실패했습니다. 같은 파일로 전송을 다시 시도할 수 있습니다.');
    }
    const confirmed: Pending = { ...value, phase: 'complete' };
    save(confirmed);
    signal.throwIfAborted();
    await finish(confirmed, signal);
  };

  const handleFile = (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;
    void run(async (signal) => {
      const existing = readPending(key, artworkId);
      if (existing.length) {
        setPending(existing);
        throw new Error('이전 업로드를 먼저 복구해 주세요.');
      }
      let presigned: PresignedUploadResponse;
      try {
        presigned = await requestMediaUploadUrl(artworkId, file.name, file.type || 'application/octet-stream', { accessToken, signal });
      } catch (cause) {
        throw new Error(sellerArtworkError(cause, '업로드 URL 발급에 실패했습니다. 파일을 다시 선택해 주세요.'));
      }
      signal.throwIfAborted();
      transfer.current = { presigned, file };
      await send(transfer.current, signal);
    });
  };

  const retry = (objectKey: string) => void run(async (signal) => {
    const value = readPending(key, artworkId).find((record) => record.objectKey === objectKey);
    if (!value) return;
    if (value.phase === 'complete') {
      await finish(value, signal);
    } else if (transfer.current?.presigned.objectKey === value.objectKey) {
      await send(transfer.current, signal);
    } else {
      throw new Error('새로고침 이전의 파일 전송은 확인할 수 없습니다. 이전 전송 내역을 정리한 뒤 새 파일을 선택해 주세요.');
    }
  });

  const discard = (objectKey: string) => {
    if (!window.confirm('확인되지 않은 전송 기록을 정리할까요? 저장소에 파일이 남아 있을 수 있습니다.')) return;
    void run(async () => {
      const value = readPending(key, artworkId).find((record) => record.objectKey === objectKey);
      if (value?.phase !== 'put') return;
      remove(value);
      setPending(readPending(key, artworkId));
    });
  };

  return (
    <section aria-labelledby={`${inputId}-heading`} className="space-y-3">
      <h3 id={`${inputId}-heading`} className="text-[14px] font-bold">사진 / 영상 업로드</h3>
      <label htmlFor={inputId} className="block text-[12px] text-copy-secondary">파일 선택</label>
      <input id={inputId} type="file" accept="image/*,video/*" disabled={!ready || busy || pending.length > 0}
        onChange={handleFile} className="block w-full text-[13px]" />
      {busy && <p role="status" className="text-[12px] text-copy-secondary">업로드 처리 중...</p>}
      {pending.map((value) => (
        <div key={value.objectKey} className="space-y-2 rounded-[10px] bg-surface-muted p-3 text-[13px]">
          <p>{value.phase === 'complete'
            ? '파일 전송은 완료되었습니다. 같은 파일의 완료 처리를 재시도해 주세요.'
            : '이전 파일의 전송 완료 여부를 확인하지 못했습니다.'}</p>
          {(value.phase === 'complete' || transfer.current?.presigned.objectKey === value.objectKey) && (
            <button type="button" disabled={busy} onClick={() => retry(value.objectKey)} className="btn-outline">
              {value.phase === 'complete' ? '업로드 완료 다시 시도' : '파일 전송 다시 시도'}
            </button>
          )}
          {value.phase === 'put' && (
            <button type="button" disabled={busy} onClick={() => discard(value.objectKey)} className="block text-sm underline">
              이전 전송 기록 정리
            </button>
          )}
        </div>
      ))}
      {message && <p role="status" className="text-[12px] text-[#437020]">{message}</p>}
      {error && <p role="alert" className="text-[12px] text-[#c13b32]">{error}</p>}
    </section>
  );
}
