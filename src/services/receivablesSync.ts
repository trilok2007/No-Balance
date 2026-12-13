import { Receivable, Transaction } from '../types/finance';
import { generateId, roundCurrency } from '../utils/format';

export interface SplitSyncResult {
  nextReceivables: Receivable[];
  changed: boolean;
  warnings: string[];
}

function getTransactionLabel(tx: Transaction): string {
  if (tx.description.trim()) return tx.description.trim();
  if (tx.categorySplits && tx.categorySplits.length > 0) {
    return `Split (${tx.categorySplits.length} categories)`;
  }
  return tx.category || 'Group expense';
}

function isSelfParticipant(name: string, isSelf?: boolean): boolean {
  if (isSelf) return true;
  const normalized = name.trim().toLowerCase();
  return normalized === 'me' || normalized === 'myself' || normalized === 'self';
}

/**
 * Reconciles receivables when a transaction is created or edited:
 * - Creates Pending entries for all non-self participants of a Split Amount transaction.
 * - Updates matching Pending entries when amounts/names/dates change.
 * - NEVER silently deletes or alters already-Received entries; preserves them and flags discrepancies.
 */
export function reconcileReceivablesForTransaction(
  existingReceivables: Receivable[],
  tx: Transaction
): SplitSyncResult {
  const nowIso = new Date().toISOString();
  const label = getTransactionLabel(tx);

  const unrelated = existingReceivables.filter(
    (r) => !(r.source === 'Split' && r.transactionId === tx.id)
  );
  const linked = existingReceivables.filter(
    (r) => r.source === 'Split' && r.transactionId === tx.id
  );

  const otherParticipants = (tx.amountSplits || []).filter(
    (p) =>
      p.name.trim().length > 0 &&
      Number(p.amount) > 0 &&
      !isSelfParticipant(p.name, p.isSelf)
  );

  // If Split Amount was turned off or removed
  if (otherParticipants.length === 0) {
    if (linked.length === 0) {
      return { nextReceivables: existingReceivables, changed: false, warnings: [] };
    }
    const receivedLinked = linked.filter((r) => r.status === 'Received');
    const warnings: string[] = [];
    const preserved = receivedLinked.map((r) => ({
      ...r,
      note: r.note
        ? r.note
        : 'Preserved received record (split removed from transaction)',
      updatedAt: nowIso,
    }));
    if (preserved.length > 0) {
      warnings.push(
        `Preserved ${preserved.length} already-received payment record${
          preserved.length > 1 ? 's' : ''
        } in Money Received.`
      );
    }
    return {
      nextReceivables: [...preserved, ...unrelated],
      changed: true,
      warnings,
    };
  }

  const warnings: string[] = [];
  const usedExistingIds = new Set<string>();
  const reconciledLinked: Receivable[] = [];

  for (const participant of otherParticipants) {
    const cleanName = participant.name.trim();
    const cleanAmt = roundCurrency(Number(participant.amount));

    // Match by participantId first, then by case-insensitive personName among unused linked rows
    let match = linked.find(
      (r) =>
        !usedExistingIds.has(r.id) &&
        r.participantId &&
        r.participantId === participant.id
    );
    if (!match) {
      match = linked.find(
        (r) =>
          !usedExistingIds.has(r.id) &&
          r.personName.trim().toLowerCase() === cleanName.toLowerCase()
      );
    }

    if (match) {
      usedExistingIds.add(match.id);
      if (match.status === 'Received') {
        // NEVER silently modify or delete an already-Received payment!
        const amtChanged = Math.abs(match.amount - cleanAmt) >= 0.01;
        if (amtChanged) {
          warnings.push(
            `${match.personName} was already marked Received (${match.amount}). Original received record was preserved.`
          );
        }
        reconciledLinked.push({
          ...match,
          transactionLabel: label,
          date: tx.date,
          note: amtChanged
            ? `Split edited to ${cleanAmt}; preserved originally received amount (${match.amount})`
            : match.note,
          updatedAt: nowIso,
        });
      } else {
        // Pending entry: safely update to match edited split
        reconciledLinked.push({
          ...match,
          participantId: participant.id,
          personName: cleanName,
          amount: cleanAmt,
          date: tx.date,
          transactionLabel: label,
          updatedAt: nowIso,
        });
      }
    } else {
      // Brand new participant -> create Pending receivable
      reconciledLinked.push({
        id: generateId('rcv'),
        source: 'Split',
        transactionId: tx.id,
        transactionLabel: label,
        participantId: participant.id,
        personName: cleanName,
        amount: cleanAmt,
        date: tx.date,
        status: 'Pending',
        note: '',
        receivedAt: '',
        createdAt: nowIso,
        updatedAt: nowIso,
      });
    }
  }

  // Handle any previously linked rows whose participants were removed in the edit
  for (const leftover of linked) {
    if (usedExistingIds.has(leftover.id)) continue;
    if (leftover.status === 'Received') {
      // Preserve Received history explicitly
      warnings.push(
        `Preserved received record for ${leftover.personName} even though they were removed from the split.`
      );
      reconciledLinked.push({
        ...leftover,
        note: leftover.note || 'Removed from split after payment was received',
        updatedAt: nowIso,
      });
    }
    // Pending removed participants are dropped cleanly
  }

  const nextReceivables = [...reconciledLinked, ...unrelated].sort((a, b) => {
    const d = b.date.localeCompare(a.date);
    if (d !== 0) return d;
    return b.createdAt.localeCompare(a.createdAt);
  });

  return {
    nextReceivables,
    changed: true,
    warnings,
  };
}

export interface DeleteReceivablesImpact {
  linkedPending: Receivable[];
  linkedReceived: Receivable[];
}

export function inspectDeleteTransactionReceivables(
  receivables: Receivable[],
  transactionId: string
): DeleteReceivablesImpact {
  const linked = receivables.filter(
    (r) => r.source === 'Split' && r.transactionId === transactionId
  );
  return {
    linkedPending: linked.filter((r) => r.status === 'Pending'),
    linkedReceived: linked.filter((r) => r.status === 'Received'),
  };
}

/**
 * Removes Pending linked receivables when a Split Amount transaction is deleted,
 * while preserving Received payment history (unlinking them cleanly with a note).
 */
export function cleanupReceivablesAfterTransactionDelete(
  receivables: Receivable[],
  transactionId: string
): { nextReceivables: Receivable[]; changed: boolean } {
  const nowIso = new Date().toISOString();
  let changed = false;
  const next: Receivable[] = [];

  for (const r of receivables) {
    if (r.source === 'Split' && r.transactionId === transactionId) {
      changed = true;
      if (r.status === 'Received') {
        next.push({
          ...r,
          transactionId: '',
          note: r.note
            ? `${r.note} (original expense deleted)`
            : 'Original split expense was deleted; received record preserved',
          updatedAt: nowIso,
        });
      }
      // Pending receivables tied to deleted expense are removed
    } else {
      next.push(r);
    }
  }

  return { nextReceivables: next, changed };
}
