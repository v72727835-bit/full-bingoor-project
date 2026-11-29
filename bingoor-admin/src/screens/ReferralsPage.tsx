import React, { useEffect, useState } from 'react';
import { fetchReferrals, ReferralRow } from '../api/admin';
import { getErrorMessage } from '../api/client';
import { Badge, CenterSpinner, ErrorBanner, formatDate } from '../components/ui';

/** Every customer who used a referral code: their phone number, whose code it was, and whether the first-order bonus was paid. */
export default function ReferralsPage() {
  const [rows, setRows] = useState<ReferralRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    fetchReferrals()
      .then(setRows)
      .catch((e) => setError(getErrorMessage(e)))
      .finally(() => setLoading(false));
  }, []);

  return (
    <>
      <div className="page-header">
        <div>
          <h1 className="page-title">Referrals</h1>
          <div className="page-subtitle">Customers who entered a referral code. The coin amounts are in Store Settings → Gold coins.</div>
        </div>
      </div>
      <ErrorBanner message={error} />
      {loading ? (
        <CenterSpinner />
      ) : rows.length === 0 ? (
        <div className="card">
          <div className="empty-state">Nobody has used a referral code yet.</div>
        </div>
      ) : (
        <div className="card">
          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>Used the code</th>
                  <th>Phone</th>
                  <th>Referred by</th>
                  <th>Referrer phone</th>
                  <th>Code</th>
                  <th>1st order bonus</th>
                  <th>Date</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((r) => (
                  <tr key={r._id}>
                    <td>{r.name}</td>
                    <td>{r.phone}</td>
                    <td>{r.referrer?.name ?? '—'}</td>
                    <td>{r.referrer?.phone ?? '—'}</td>
                    <td>{r.referrer?.code ?? '—'}</td>
                    <td>{r.firstOrderBonusPaid ? <Badge tone="success">Paid</Badge> : <Badge tone="warn">Waiting</Badge>}</td>
                    <td>{r.usedAt ? formatDate(r.usedAt) : '—'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </>
  );
}
