'use client';

import { useCallback, useEffect, useState } from 'react';
import { isCurrentMemberSession, type MemberSession } from '@/lib/memberSession';
import type { MemberRequest } from '@/lib/api';

type Loader<T> = (request: MemberRequest) => Promise<T>;

type Result<T> =
  | { status: 'loading' }
  | { status: 'success'; data: T }
  | { status: 'failure'; error: unknown };

export function useMyResource<T>(session: MemberSession | null, load: Loader<T>) {
  const [revision, setRevision] = useState(0);
  const [response, setResponse] = useState<{
    session: MemberSession;
    load: Loader<T>;
    revision: number;
    result: Result<T>;
  } | null>(null);

  useEffect(() => {
    if (!session || !isCurrentMemberSession(session)) return;
    const controller = new AbortController();

    function save(result: Result<T>) {
      if (session && !controller.signal.aborted && isCurrentMemberSession(session)) {
        setResponse({ session, load, revision, result });
      }
    }

    load({ accessToken: session.accessToken, signal: controller.signal }).then(
      (data) => save({ status: 'success', data }),
      (error) => save({ status: 'failure', error }),
    );
    return () => controller.abort();
  }, [session, load, revision]);

  const reload = useCallback(() => setRevision((value) => value + 1), []);
  const result: Result<T> =
    response && response.session === session && response.load === load && response.revision === revision
      ? response.result
      : { status: 'loading' };
  return { result, reload };
}
