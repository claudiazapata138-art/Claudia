import {
  Timestamp,
  collection,
  deleteDoc,
  deleteField,
  doc,
  getDoc,
  getDocFromServer,
  getDocs,
  limit,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
  type Unsubscribe
} from 'firebase/firestore';
import type { User } from 'firebase/auth';
import {
  db,
  auth,
  WORKSPACE_ID,
  OperationType,
  handleFirestoreError,
  isBootstrappedAdminUser,
  toSafeFirestoreId
} from '../firebase';
import {
  MachineConfig,
  OrderOverallStatus,
  OrderPriority,
  ProductionOrder,
  UserAccount
} from '../types';
import { PRINTING_STAGES } from '../data/initialData';
import { safeTimeMs } from '../utils/dateUtils';

export interface CloudTeamMember {
  workspaceId: string;
  uid: string;
  email: string;
  displayName?: string;
  accessLevel: 'admin' | 'member';
  active: boolean;
  serverCreatedAt?: unknown;
  serverUpdatedAt?: unknown;
}

export interface CloudJoinRequest {
  workspaceId: string;
  uid: string;
  email: string;
  displayName?: string;
  note?: string;
  serverCreatedAt?: unknown;
  serverUpdatedAt?: unknown;
}

export interface CloudSyncState {
  pendingCount: number;
  failedCount: number;
  lastError: string | null;
  isRetrying: boolean;
}

const VALID_PRIORITIES: OrderPriority[] = ['urgente', 'alta', 'normal', 'baja'];
const VALID_STATUSES: OrderOverallStatus[] = [
  'en_espera',
  'en_proceso',
  'pausada',
  'finalizada',
  'entregada'
];

const utf8Encoder = typeof TextEncoder !== 'undefined' ? new TextEncoder() : null;

function utf8ByteLength(str: string): number {
  if (!utf8Encoder) return str.length;
  return utf8Encoder.encode(str).length;
}

function truncateUtf8(str: string, maxBytes: number): string {
  if (maxBytes <= 0 || str.length === 0) return '';
  const sliced = str.slice(0, maxBytes);
  if (!utf8Encoder || utf8ByteLength(sliced) <= maxBytes) {
    return sliced;
  }
  let bytes = 0;
  let end = 0;
  for (const ch of sliced) {
    const chBytes = utf8Encoder.encode(ch).length;
    if (bytes + chBytes > maxBytes) break;
    bytes += chBytes;
    end += ch.length;
  }
  return sliced.slice(0, end);
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  if (value === null || typeof value !== 'object') return false;
  const proto = Object.getPrototypeOf(value);
  return proto === Object.prototype || proto === null;
}

function stripUndefinedDeep<T>(value: T): T {
  if (value instanceof Date) {
    return value.toISOString() as unknown as T;
  }
  if (Array.isArray(value)) {
    return value
      .filter((item) => item !== undefined && !(typeof item === 'number' && !Number.isFinite(item)))
      .map((item) => stripUndefinedDeep(item)) as unknown as T;
  }
  if (isPlainObject(value)) {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value)) {
      if (v === undefined || (typeof v === 'number' && !Number.isFinite(v))) continue;
      out[k] = stripUndefinedDeep(v);
    }
    return out as T;
  }
  return value;
}

function clampString(value: unknown, maxLen: number, fallback = ''): string {
  const str = typeof value === 'string' ? value : value == null ? fallback : String(value);
  return truncateUtf8(str, maxLen);
}

function optionalString(value: unknown, maxLen: number): string | undefined {
  if (typeof value !== 'string') return undefined;
  const trimmed = truncateUtf8(value, maxLen);
  return trimmed.length > 0 ? trimmed : undefined;
}

function optionalNumber(value: unknown): number | undefined {
  if (typeof value !== 'number' || !Number.isFinite(value)) return undefined;
  return value;
}

function nonNegativeNumber(value: unknown, fallback = 0): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) return fallback;
  return Math.max(0, value);
}

interface RemoteOrderMeta {
  serverCreatedAt: Timestamp | undefined;
  rawId?: string;
  createdAt: string;
  status?: OrderOverallStatus;
  unitPrice?: number;
  totalPrice?: number;
  currency?: string;
  remoteKeys?: Set<string>;
}

const REQUIRED_ORDER_PAYLOAD_KEYS = [
  'workspaceId', 'id', 'client', 'jobName', 'productType', 'quantity',
  'paper', 'priority', 'entryDate', 'deliveryDate', 'stages',
  'currentStageId', 'status', 'mermaTotal', 'history',
  'createdAt', 'updatedAt', 'updatedByUid', 'serverCreatedAt', 'serverUpdatedAt'
];

const ALLOWED_ORDER_PAYLOAD_KEYS = new Set([
  'workspaceId', 'id', 'purchaseOrder', 'itemCode', 'client', 'jobName',
  'productType', 'quantity', 'sheetsInRun', 'paper', 'inkColors',
  'priority', 'priorityMode', 'entryDate', 'deliveryDate', 'stages',
  'currentStageId', 'status', 'specialInstructions', 'finishingDetails',
  'finishingSpecs', 'mermaTotal', 'unitPrice', 'totalPrice', 'currency',
  'history', 'assignedOperator',
  'readyForAudit', 'readyForAuditAt', 'readyForAuditBy',
  'readyForDelivery', 'readyForDeliveryAt', 'readyForDeliveryBy',
  'inRevision', 'inRevisionAt', 'inRevisionBy',
  'inDieCut', 'inDieCutAt', 'inDieCutBy',
  'inThreading', 'inThreadingAt', 'inThreadingBy',
  'inMounting', 'inMountingAt', 'inMountingBy',
  'inSpotUv', 'inSpotUvAt', 'inSpotUvBy',
  'inLaminating', 'inLaminatingAt', 'inLaminatingBy',
  'inFoils', 'inFoilsAt', 'inFoilsBy',
  'inPerforation', 'inPerforationAt', 'inPerforationBy',
  'inCutting', 'inCuttingAt', 'inCuttingBy',
  'createdAt', 'updatedAt', 'updatedByUid', 'serverCreatedAt', 'serverUpdatedAt'
]);

const OPTIONAL_ORDER_STRING_LIMITS: Array<[string, number]> = [
  ['purchaseOrder', 128],
  ['itemCode', 128],
  ['inkColors', 100],
  ['specialInstructions', 2000],
  ['finishingDetails', 2000],
  ['currency', 10],
  ['assignedOperator', 128],
  ['readyForAuditAt', 64],
  ['readyForAuditBy', 128],
  ['readyForDeliveryAt', 64],
  ['readyForDeliveryBy', 128],
  ['inRevisionAt', 64],
  ['inRevisionBy', 128],
  ['inDieCutAt', 64],
  ['inDieCutBy', 128],
  ['inThreadingAt', 64],
  ['inThreadingBy', 128],
  ['inMountingAt', 64],
  ['inMountingBy', 128],
  ['inSpotUvAt', 64],
  ['inSpotUvBy', 128],
  ['inLaminatingAt', 64],
  ['inLaminatingBy', 128],
  ['inFoilsAt', 64],
  ['inFoilsBy', 128],
  ['inPerforationAt', 64],
  ['inPerforationBy', 128],
  ['inCuttingAt', 64],
  ['inCuttingBy', 128]
];

const OPTIONAL_ORDER_NUMBER_KEYS = ['sheetsInRun', 'unitPrice', 'totalPrice'];

const OPTIONAL_ORDER_BOOL_KEYS = [
  'readyForAudit',
  'readyForDelivery',
  'inRevision',
  'inDieCut',
  'inThreading',
  'inMounting',
  'inSpotUv',
  'inLaminating',
  'inFoils',
  'inPerforation',
  'inCutting'
];

function isTimestampOrSentinel(value: unknown): boolean {
  if (value instanceof Timestamp) return true;
  if (value !== null && typeof value === 'object' && !isPlainObject(value)) {
    const ctorName = Object.getPrototypeOf(value)?.constructor?.name;
    return typeof ctorName === 'string' && ctorName.includes('FieldValue');
  }
  return false;
}

function checkStringBound(
  payload: Record<string, unknown>,
  key: string,
  minLen: number,
  maxLen: number,
  issues: string[]
) {
  const val = payload[key];
  if (typeof val !== 'string') {
    issues.push(`${key}:not_string(${typeof val})`);
    return;
  }
  const bytes = utf8ByteLength(val);
  if (val.length < minLen || val.length > maxLen || bytes > maxLen) {
    issues.push(`${key}:len(${val.length}/${bytes})`);
  }
}

function diagnoseOrderPayload(
  payload: Record<string, unknown>,
  uid: string,
  serverRaw?: Record<string, unknown>
): string[] {
  const issues: string[] = [];
  for (const reqKey of REQUIRED_ORDER_PAYLOAD_KEYS) {
    if (!(reqKey in payload)) {
      issues.push(`missing_key:${reqKey}`);
    }
  }
  for (const key of Object.keys(payload)) {
    if (!ALLOWED_ORDER_PAYLOAD_KEYS.has(key)) {
      issues.push(`unexpected_key:${key}`);
    }
  }
  if (payload.workspaceId !== WORKSPACE_ID) issues.push('workspaceId');
  checkStringBound(payload, 'id', 1, 128, issues);
  checkStringBound(payload, 'client', 1, 200, issues);
  checkStringBound(payload, 'jobName', 1, 400, issues);
  checkStringBound(payload, 'productType', 0, 200, issues);
  if (typeof payload.quantity !== 'number' || !Number.isFinite(payload.quantity) || payload.quantity < 0) issues.push('quantity');
  checkStringBound(payload, 'paper', 0, 300, issues);
  if (!VALID_PRIORITIES.includes(payload.priority as OrderPriority)) issues.push(`priority:${String(payload.priority)}`);
  if ('priorityMode' in payload && payload.priorityMode !== 'auto' && payload.priorityMode !== 'manual') {
    issues.push(`priorityMode:${String(payload.priorityMode)}`);
  }
  checkStringBound(payload, 'entryDate', 0, 64, issues);
  checkStringBound(payload, 'deliveryDate', 0, 64, issues);
  if (!Array.isArray(payload.stages) || payload.stages.length < 1 || payload.stages.length > 15 || !isPlainObject(payload.stages[0])) issues.push('stages');
  checkStringBound(payload, 'currentStageId', 1, 64, issues);
  if (!VALID_STATUSES.includes(payload.status as OrderOverallStatus)) issues.push(`status:${String(payload.status)}`);
  if (typeof payload.mermaTotal !== 'number' || !Number.isFinite(payload.mermaTotal) || payload.mermaTotal < 0) issues.push('mermaTotal');
  if (!Array.isArray(payload.history) || payload.history.length > 30 || (payload.history.length > 0 && !isPlainObject(payload.history[0]))) issues.push('history');
  checkStringBound(payload, 'createdAt', 0, 64, issues);
  checkStringBound(payload, 'updatedAt', 0, 64, issues);
  if (typeof payload.updatedByUid !== 'string' || payload.updatedByUid.length > 128 || payload.updatedByUid !== uid) issues.push('updatedByUid');
  if (!isTimestampOrSentinel(payload.serverCreatedAt)) issues.push('serverCreatedAt');
  if (!isTimestampOrSentinel(payload.serverUpdatedAt)) issues.push('serverUpdatedAt');

  for (const [optKey, maxLen] of OPTIONAL_ORDER_STRING_LIMITS) {
    if (optKey in payload) {
      checkStringBound(payload, optKey, 0, maxLen, issues);
    }
  }
  for (const numKey of OPTIONAL_ORDER_NUMBER_KEYS) {
    if (numKey in payload && (typeof payload[numKey] !== 'number' || !Number.isFinite(payload[numKey] as number))) {
      issues.push(`${numKey}:invalid_number`);
    }
  }
  for (const boolKey of OPTIONAL_ORDER_BOOL_KEYS) {
    if (boolKey in payload && typeof payload[boolKey] !== 'boolean') {
      issues.push(`${boolKey}:not_bool`);
    }
  }
  if ('finishingSpecs' in payload && !isPlainObject(payload.finishingSpecs)) {
    issues.push('finishingSpecs:not_map');
  }

  if (serverRaw) {
    if (typeof serverRaw.workspaceId !== 'string' || serverRaw.workspaceId !== WORKSPACE_ID) issues.push(`remote_workspaceId:${String(serverRaw.workspaceId)}`);
    if (typeof serverRaw.id !== 'string' || serverRaw.id !== payload.id) issues.push('remote_id_mismatch');
    if (typeof serverRaw.createdAt !== 'string' || ('createdAt' in payload && payload.createdAt !== serverRaw.createdAt)) issues.push('remote_createdAt_mismatch');
    if (!(serverRaw.serverCreatedAt instanceof Timestamp)) issues.push('remote_serverCreatedAt_not_timestamp');
    const extraServerKeys = Object.keys(serverRaw).filter((k) => !ALLOWED_ORDER_PAYLOAD_KEYS.has(k));
    if (extraServerKeys.length > 0) {
      issues.push(`remote_extra_keys:${extraServerKeys.join(',')}`);
    }
  }
  return issues;
}

function buildCompactDiagSummary(payload: Record<string, unknown>): string {
  const idStr = typeof payload.id === 'string' ? payload.id : '';
  const clientStr = typeof payload.client === 'string' ? payload.client : '';
  const jobStr = typeof payload.jobName === 'string' ? payload.jobName : '';
  const svCr = payload.serverCreatedAt instanceof Timestamp
    ? 'ts'
    : Object.getPrototypeOf(payload.serverCreatedAt)?.constructor?.name || typeof payload.serverCreatedAt;
  const svUp = payload.serverUpdatedAt instanceof Timestamp
    ? 'ts'
    : Object.getPrototypeOf(payload.serverUpdatedAt)?.constructor?.name || typeof payload.serverUpdatedAt;
  const optKeys = Object.keys(payload)
    .filter((k) => !REQUIRED_ORDER_PAYLOAD_KEYS.includes(k))
    .sort()
    .join(',');
  return `k=${Object.keys(payload).length},opt=[${optKeys}],id=${idStr.length}/${utf8ByteLength(idStr)},cl=${clientStr.length}/${utf8ByteLength(clientStr)},jb=${jobStr.length}/${utf8ByteLength(jobStr)},st=${String(payload.status)},pr=${String(payload.priority)},stg=${Array.isArray(payload.stages) ? payload.stages.length : -1},his=${Array.isArray(payload.history) ? payload.history.length : -1},sv=${svCr}/${svUp}`;
}

class CloudSyncService {
  private cloudReady = false;
  private isAdminUser = false;

  private remoteOrderMeta = new Map<string, RemoteOrderMeta>();
  private remoteMachineCreatedAt = new Map<string, unknown>();
  private remoteStaffCreatedAt = new Map<string, unknown>();
  private knownRemoteOrderIds = new Set<string>();
  private knownRemoteMachineIds = new Set<string>();
  private knownRemoteStaffIds = new Set<string>();
  private orderWriteQueues = new Map<string, Promise<void>>();
  private pendingWriteUpdatedAt = new Map<string, string>();
  private batchPendingOrderIds = new Set<string>();
  private failedWriteUpdatedAt = new Map<string, string>();
  private syncErrorListeners = new Set<(message: string) => void>();
  private syncStateListeners = new Set<(state: CloudSyncState) => void>();
  private lastSyncError: string | null = null;
  private retryingFailedOrders = false;

  public getSyncState(): CloudSyncState {
    const pendingIds = new Set<string>([
      ...this.orderWriteQueues.keys(),
      ...this.batchPendingOrderIds
    ]);
    return {
      pendingCount: pendingIds.size,
      failedCount: this.failedWriteUpdatedAt.size,
      lastError: this.lastSyncError,
      isRetrying: this.retryingFailedOrders
    };
  }

  public onSyncStateChange(listener: (state: CloudSyncState) => void): () => void {
    this.syncStateListeners.add(listener);
    listener(this.getSyncState());
    return () => {
      this.syncStateListeners.delete(listener);
    };
  }

  private emitSyncState() {
    if (this.failedWriteUpdatedAt.size === 0 && !this.retryingFailedOrders) {
      this.lastSyncError = null;
    }
    const state = this.getSyncState();
    this.syncStateListeners.forEach((cb) => cb(state));
  }

  public isOrderWritePending(orderId: string): boolean {
    const docId = toSafeFirestoreId(orderId);
    return this.orderWriteQueues.has(docId) || this.batchPendingOrderIds.has(docId);
  }

  public hasFailedOrderSync(orderId: string): boolean {
    const docId = toSafeFirestoreId(orderId);
    return this.failedWriteUpdatedAt.has(docId);
  }

  public hasFailedOrderWrites(): boolean {
    return this.failedWriteUpdatedAt.size > 0;
  }

  public async retryFailedOrders(localOrders: ProductionOrder[]): Promise<number> {
    if (
      !this.isConnected() ||
      !auth.currentUser ||
      this.failedWriteUpdatedAt.size === 0 ||
      this.retryingFailedOrders
    ) {
      return 0;
    }
    this.retryingFailedOrders = true;
    this.emitSyncState();
    try {
      const failedDocIds = new Set(this.failedWriteUpdatedAt.keys());
      const toRetry = localOrders.filter((o) => failedDocIds.has(toSafeFirestoreId(o.id)));
      if (toRetry.length === 0) {
        this.failedWriteUpdatedAt.clear();
        this.lastSyncError = null;
        return 0;
      }
      let succeeded = 0;
      for (const order of toRetry) {
        try {
          await this.upsertOrder(order);
          if (!this.failedWriteUpdatedAt.has(toSafeFirestoreId(order.id))) {
            succeeded++;
          }
        } catch {
          // upsertOrder records failedWriteUpdatedAt on error
        }
      }
      return succeeded;
    } finally {
      this.retryingFailedOrders = false;
      this.emitSyncState();
    }
  }

  public getPendingOrderUpdatedAt(orderId: string): string | undefined {
    const docId = toSafeFirestoreId(orderId);
    return this.pendingWriteUpdatedAt.get(docId) ?? this.failedWriteUpdatedAt.get(docId);
  }

  public onSyncError(listener: (message: string) => void): () => void {
    this.syncErrorListeners.add(listener);
    return () => {
      this.syncErrorListeners.delete(listener);
    };
  }

  private emitSyncError(err: unknown, contextLabel: string) {
    let detail = err instanceof Error ? err.message : String(err);
    try {
      const parsed = JSON.parse(detail) as { error?: string; path?: string };
      if (parsed && typeof parsed.error === 'string') {
        detail = parsed.path ? `${parsed.path}: ${parsed.error}` : parsed.error;
      }
    } catch {
      // keep raw message
    }
    const shortDetail = detail.split(' [step=')[0].slice(0, 180);
    const message = `Error al guardar en la nube (${contextLabel}): ${shortDetail}`;
    if (this.failedWriteUpdatedAt.size > 0) {
      this.lastSyncError = message;
      this.emitSyncState();
    }
    this.syncErrorListeners.forEach((cb) => cb(message));
  }

  public setCloudState(ready: boolean, isAdmin: boolean) {
    this.cloudReady = ready;
    this.isAdminUser = isAdmin;
    if (!ready) {
      this.remoteOrderMeta.clear();
      this.remoteMachineCreatedAt.clear();
      this.remoteStaffCreatedAt.clear();
      this.knownRemoteOrderIds.clear();
      this.knownRemoteMachineIds.clear();
      this.knownRemoteStaffIds.clear();
      this.batchPendingOrderIds.clear();
      this.failedWriteUpdatedAt.clear();
      this.lastSyncError = null;
      this.retryingFailedOrders = false;
    }
    this.emitSyncState();
  }

  public isConnected(): boolean {
    return this.cloudReady && Boolean(auth.currentUser);
  }

  public isAdmin(): boolean {
    return this.isConnected() && this.isAdminUser;
  }

  public async checkUserAuthorization(
    user: User
  ): Promise<{ authorized: boolean; accessLevel: 'admin' | 'member' | null }> {
    if (!user.emailVerified) {
      return { authorized: false, accessLevel: null };
    }
    if (isBootstrappedAdminUser(user)) {
      return { authorized: true, accessLevel: 'admin' };
    }

    const memberPath = `team_members/${user.uid}`;
    try {
      const snap = await getDoc(doc(db, 'team_members', user.uid));
      if (!snap.exists()) {
        return { authorized: false, accessLevel: null };
      }
      const data = snap.data() as CloudTeamMember;
      if (data.active === true && data.workspaceId === WORKSPACE_ID) {
        return {
          authorized: true,
          accessLevel: data.accessLevel === 'admin' ? 'admin' : 'member'
        };
      }
      return { authorized: false, accessLevel: null };
    } catch (err) {
      // Permission denied simply means user doc isn't authorized yet if rules block, or handle structured error
      console.warn('No membership record yet for user:', user.email, err);
      return { authorized: false, accessLevel: null };
    }
  }

  public subscribeOwnMembership(
    uid: string,
    onUpdate: (member: CloudTeamMember | null) => void
  ): Unsubscribe {
    const memberRef = doc(db, 'team_members', uid);
    return onSnapshot(
      memberRef,
      (snap) => {
        if (!snap.exists()) {
          onUpdate(null);
          return;
        }
        onUpdate(snap.data() as CloudTeamMember);
      },
      () => {
        // Non-admin waiting for approval may receive permission errors until doc exists; ignore silently
      }
    );
  }

  public async hasPendingJoinRequest(uid: string): Promise<boolean> {
    try {
      const snap = await getDoc(doc(db, 'join_requests', uid));
      return snap.exists();
    } catch {
      return false;
    }
  }

  public async requestWorkspaceAccess(user: User, note?: string): Promise<void> {
    if (!user.email || !user.emailVerified) {
      throw new Error('Tu cuenta de Google debe tener el correo verificado.');
    }
    const path = `join_requests/${user.uid}`;
    try {
      const reqRef = doc(db, 'join_requests', user.uid);
      const existingSnap = await getDoc(reqRef);
      const cleanEmail = clampString(user.email, 200);
      const cleanDisplayName = optionalString(user.displayName || user.email.split('@')[0], 120);
      const cleanNote = optionalString((note || '').trim(), 200);

      if (existingSnap.exists()) {
        const existingData = existingSnap.data() as Record<string, unknown>;
        const hasValidCreatedAt = existingData?.serverCreatedAt instanceof Timestamp;
        await updateDoc(
          reqRef,
          stripUndefinedDeep({
            workspaceId: WORKSPACE_ID,
            uid: user.uid,
            email: cleanEmail,
            displayName: cleanDisplayName ?? deleteField(),
            note: cleanNote ?? deleteField(),
            ...(hasValidCreatedAt ? {} : { serverCreatedAt: serverTimestamp() }),
            serverUpdatedAt: serverTimestamp()
          })
        );
      } else {
        await setDoc(
          reqRef,
          stripUndefinedDeep({
            workspaceId: WORKSPACE_ID,
            uid: user.uid,
            email: cleanEmail,
            displayName: cleanDisplayName,
            note: cleanNote,
            serverCreatedAt: serverTimestamp(),
            serverUpdatedAt: serverTimestamp()
          })
        );
      }
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, path);
    }
  }

  public async cancelJoinRequest(uid: string): Promise<void> {
    const path = `join_requests/${uid}`;
    try {
      await deleteDoc(doc(db, 'join_requests', uid));
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, path);
    }
  }

  public async approveJoinRequest(
    req: CloudJoinRequest,
    accessLevel: 'admin' | 'member'
  ): Promise<void> {
    const memberPath = `team_members/${req.uid}`;
    try {
      const memberRef = doc(db, 'team_members', req.uid);
      const existingMemberSnap = await getDoc(memberRef);

      const batch = writeBatch(db);
      if (existingMemberSnap.exists()) {
        batch.update(
          memberRef,
          stripUndefinedDeep({
            email: clampString(req.email, 200),
            displayName: optionalString(req.displayName, 120) ?? deleteField(),
            accessLevel,
            active: true,
            serverUpdatedAt: serverTimestamp()
          })
        );
      } else {
        batch.set(
          memberRef,
          stripUndefinedDeep({
            workspaceId: WORKSPACE_ID,
            uid: req.uid,
            email: clampString(req.email, 200),
            displayName: optionalString(req.displayName, 120),
            accessLevel,
            active: true,
            serverCreatedAt: serverTimestamp(),
            serverUpdatedAt: serverTimestamp()
          })
        );
      }
      batch.delete(doc(db, 'join_requests', req.uid));
      await batch.commit();
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, memberPath);
    }
  }

  public async rejectJoinRequest(uid: string): Promise<void> {
    const path = `join_requests/${uid}`;
    try {
      await deleteDoc(doc(db, 'join_requests', uid));
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, path);
    }
  }

  public async updateTeamMember(
    member: CloudTeamMember,
    updates: Partial<Pick<CloudTeamMember, 'accessLevel' | 'active'>>
  ): Promise<void> {
    const path = `team_members/${member.uid}`;
    try {
      await updateDoc(
        doc(db, 'team_members', member.uid),
        stripUndefinedDeep({
          accessLevel: updates.accessLevel ?? member.accessLevel,
          active: updates.active ?? member.active,
          serverUpdatedAt: serverTimestamp()
        })
      );
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, path);
    }
  }

  public async removeTeamMember(uid: string): Promise<void> {
    const path = `team_members/${uid}`;
    try {
      await deleteDoc(doc(db, 'team_members', uid));
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, path);
    }
  }

  // --- Sanitizers matching firestore.rules ---
  private buildOrderPayload(
    order: ProductionOrder,
    uid: string,
    existingMeta?: RemoteOrderMeta
  ): Record<string, unknown> {
    const nowIso = new Date().toISOString();

    const stagesSource =
      Array.isArray(order.stages) && order.stages.length > 0
        ? order.stages.slice(0, 15)
        : PRINTING_STAGES.map((s) => ({
            id: s.id,
            name: s.name,
            status: 'pending' as const,
            machine: s.defaultMachines[0],
            required: false
          }));

    const cleanStages = stagesSource.map((st) =>
      stripUndefinedDeep(isPlainObject(st) ? { ...st } : {})
    );
    const cleanHistory = (Array.isArray(order.history) ? order.history : [])
      .slice(0, 30)
      .map((entry) => stripUndefinedDeep(isPlainObject(entry) ? { ...entry } : {}));

    const cleanSpecs =
      isPlainObject(order.finishingSpecs) && Object.keys(order.finishingSpecs).length > 0
        ? stripUndefinedDeep(order.finishingSpecs)
        : undefined;

    const priority: OrderPriority = VALID_PRIORITIES.includes(order.priority)
      ? order.priority
      : 'normal';
    const status: OrderOverallStatus = VALID_STATUSES.includes(order.status)
      ? order.status
      : 'en_espera';

    // Non-admins cannot mutate price fields or createdAt on existing docs
    const createdAt =
      existingMeta !== undefined
        ? existingMeta.createdAt
        : clampString(order.createdAt || nowIso, 64, nowIso).trim() || nowIso;
    const unitPrice =
      !this.isAdminUser && existingMeta
        ? existingMeta.unitPrice
        : optionalNumber(order.unitPrice);
    const totalPrice =
      !this.isAdminUser && existingMeta
        ? existingMeta.totalPrice
        : optionalNumber(order.totalPrice);
    const currency =
      !this.isAdminUser && existingMeta
        ? existingMeta.currency
        : optionalString(order.currency, 10);

    const payload: Record<string, unknown> = {
      workspaceId: WORKSPACE_ID,
      id: existingMeta?.rawId || clampString(order.id, 128).trim() || `OP-${Date.now()}`,
      purchaseOrder: optionalString(order.purchaseOrder, 128),
      itemCode: optionalString(order.itemCode, 128),
      client: clampString(order.client, 200, 'Cliente').trim() || 'Cliente',
      jobName:
        clampString(order.jobName || order.productType, 400, 'Trabajo').trim() || 'Trabajo',
      productType: clampString(order.productType ?? '', 200),
      quantity: nonNegativeNumber(order.quantity, 0),
      sheetsInRun: optionalNumber(order.sheetsInRun),
      paper: clampString(order.paper ?? '', 300),
      inkColors: optionalString(order.inkColors, 100),
      priority,
      priorityMode: order.priorityMode === 'manual' ? 'manual' : 'auto',
      entryDate: clampString(order.entryDate || nowIso, 64, nowIso).trim() || nowIso,
      deliveryDate: clampString(order.deliveryDate || nowIso, 64, nowIso).trim() || nowIso,
      stages: cleanStages,
      currentStageId: clampString(order.currentStageId || 'printing', 64, 'printing').trim() || 'printing',
      status,
      specialInstructions: optionalString(order.specialInstructions, 2000),
      finishingDetails: optionalString(order.finishingDetails, 2000),
      finishingSpecs: cleanSpecs,
      mermaTotal: nonNegativeNumber(order.mermaTotal, 0),
      unitPrice,
      totalPrice,
      currency,
      history: cleanHistory,
      assignedOperator: optionalString(order.assignedOperator, 128),
      readyForAudit: typeof order.readyForAudit === 'boolean' ? order.readyForAudit : undefined,
      readyForAuditAt: optionalString(order.readyForAuditAt, 64),
      readyForAuditBy: optionalString(order.readyForAuditBy, 128),
      readyForDelivery:
        typeof order.readyForDelivery === 'boolean' ? order.readyForDelivery : undefined,
      readyForDeliveryAt: optionalString(order.readyForDeliveryAt, 64),
      readyForDeliveryBy: optionalString(order.readyForDeliveryBy, 128),
      inRevision: typeof order.inRevision === 'boolean' ? order.inRevision : undefined,
      inRevisionAt: optionalString(order.inRevisionAt, 64),
      inRevisionBy: optionalString(order.inRevisionBy, 128),
      inDieCut: typeof order.inDieCut === 'boolean' ? order.inDieCut : undefined,
      inDieCutAt: optionalString(order.inDieCutAt, 64),
      inDieCutBy: optionalString(order.inDieCutBy, 128),
      inThreading: typeof order.inThreading === 'boolean' ? order.inThreading : undefined,
      inThreadingAt: optionalString(order.inThreadingAt, 64),
      inThreadingBy: optionalString(order.inThreadingBy, 128),
      inMounting: typeof order.inMounting === 'boolean' ? order.inMounting : undefined,
      inMountingAt: optionalString(order.inMountingAt, 64),
      inMountingBy: optionalString(order.inMountingBy, 128),
      inSpotUv: typeof order.inSpotUv === 'boolean' ? order.inSpotUv : undefined,
      inSpotUvAt: optionalString(order.inSpotUvAt, 64),
      inSpotUvBy: optionalString(order.inSpotUvBy, 128),
      inLaminating: typeof order.inLaminating === 'boolean' ? order.inLaminating : undefined,
      inLaminatingAt: optionalString(order.inLaminatingAt, 64),
      inLaminatingBy: optionalString(order.inLaminatingBy, 128),
      inFoils: typeof order.inFoils === 'boolean' ? order.inFoils : undefined,
      inFoilsAt: optionalString(order.inFoilsAt, 64),
      inFoilsBy: optionalString(order.inFoilsBy, 128),
      inPerforation: typeof order.inPerforation === 'boolean' ? order.inPerforation : undefined,
      inPerforationAt: optionalString(order.inPerforationAt, 64),
      inPerforationBy: optionalString(order.inPerforationBy, 128),
      inCutting: typeof order.inCutting === 'boolean' ? order.inCutting : undefined,
      inCuttingAt: optionalString(order.inCuttingAt, 64),
      inCuttingBy: optionalString(order.inCuttingBy, 128),
      createdAt,
      updatedAt: clampString(order.updatedAt || nowIso, 64, nowIso).trim() || nowIso,
      updatedByUid: uid,
      serverCreatedAt: existingMeta?.serverCreatedAt ?? serverTimestamp(),
      serverUpdatedAt: serverTimestamp()
    };

    return stripUndefinedDeep(payload);
  }

  private buildOrderUpdatePayload(
    order: ProductionOrder,
    uid: string,
    existingMeta?: RemoteOrderMeta,
    repairServerCreatedAt = false
  ): Record<string, unknown> {
    const full = this.buildOrderPayload(order, uid, undefined);
    delete full.workspaceId;
    delete full.id;
    delete full.createdAt;
    if (repairServerCreatedAt) {
      full.serverCreatedAt = serverTimestamp();
    } else {
      delete full.serverCreatedAt;
    }

    const optionalFields = [
      'purchaseOrder',
      'itemCode',
      'sheetsInRun',
      'specialInstructions',
      'finishingDetails',
      'finishingSpecs',
      'assignedOperator',
      'readyForAudit',
      'readyForAuditAt',
      'readyForAuditBy',
      'readyForDelivery',
      'readyForDeliveryAt',
      'readyForDeliveryBy',
      'inRevision',
      'inRevisionAt',
      'inRevisionBy',
      'inDieCut',
      'inDieCutAt',
      'inDieCutBy',
      'inThreading',
      'inThreadingAt',
      'inThreadingBy',
      'inMounting',
      'inMountingAt',
      'inMountingBy',
      'inSpotUv',
      'inSpotUvAt',
      'inSpotUvBy',
      'inLaminating',
      'inLaminatingAt',
      'inLaminatingBy',
      'inFoils',
      'inFoilsAt',
      'inFoilsBy',
      'inPerforation',
      'inPerforationAt',
      'inPerforationBy',
      'inCutting',
      'inCuttingAt',
      'inCuttingBy'
    ];

    if (this.isAdminUser) {
      optionalFields.push('inkColors', 'unitPrice', 'totalPrice', 'currency');
    } else {
      // Non-admin updates cannot modify price/inkColors fields per firestore.rules
      delete full.inkColors;
      delete full.unitPrice;
      delete full.totalPrice;
      delete full.currency;
    }

    const remoteKeys = existingMeta?.remoteKeys;
    for (const key of optionalFields) {
      if (!(key in full) && (!remoteKeys || remoteKeys.has(key))) {
        full[key] = deleteField();
      }
    }

    return full;
  }

  private buildMachinePayload(
    machine: MachineConfig,
    existingCreatedAt?: unknown
  ): Record<string, unknown> {
    const safeId = toSafeFirestoreId(machine.id);
    const status =
      machine.status === 'maintenance' || machine.status === 'offline' ? machine.status : 'active';
    return stripUndefinedDeep({
      workspaceId: WORKSPACE_ID,
      id: safeId,
      name: clampString(machine.name, 120, 'Máquina').trim() || 'Máquina',
      stageId: clampString(machine.stageId, 64, 'printing'),
      brandModel: optionalString(machine.brandModel, 120),
      status,
      defaultOperator: optionalString(machine.defaultOperator, 120),
      serverCreatedAt: existingCreatedAt || serverTimestamp(),
      serverUpdatedAt: serverTimestamp()
    });
  }

  private buildMachineUpdatePayload(machine: MachineConfig): Record<string, unknown> {
    const full = this.buildMachinePayload(machine, undefined);
    delete full.workspaceId;
    delete full.id;
    delete full.serverCreatedAt;
    for (const key of ['brandModel', 'defaultOperator']) {
      if (!(key in full)) full[key] = deleteField();
    }
    return full;
  }

  private buildStaffUserPayload(
    user: UserAccount,
    existingCreatedAt?: unknown
  ): Record<string, unknown> {
    const safeId = toSafeFirestoreId(user.id);
    return stripUndefinedDeep({
      workspaceId: WORKSPACE_ID,
      id: safeId,
      username: clampString(user.username, 64, 'usuario').trim() || 'usuario',
      fullName: clampString(user.fullName, 120, 'Usuario').trim() || 'Usuario',
      role: user.role === 'admin' ? 'admin' : 'operator',
      roleTitle: optionalString(user.roleTitle, 80),
      stationSpecialty: optionalString(user.stationSpecialty, 64),
      permissions: isPlainObject(user.permissions)
        ? stripUndefinedDeep({ ...user.permissions })
        : undefined,
      passwordHash: clampString(user.passwordHash ?? '', 128),
      pin: optionalString(user.pin, 32),
      avatarBg: optionalString(user.avatarBg, 64),
      serverCreatedAt: existingCreatedAt || serverTimestamp(),
      serverUpdatedAt: serverTimestamp()
    });
  }

  private buildStaffUserUpdatePayload(user: UserAccount): Record<string, unknown> {
    const full = this.buildStaffUserPayload(user, undefined);
    delete full.workspaceId;
    delete full.id;
    delete full.serverCreatedAt;
    for (const key of ['roleTitle', 'stationSpecialty', 'permissions', 'pin', 'avatarBg']) {
      if (!(key in full)) full[key] = deleteField();
    }
    return full;
  }

  private fromRemoteOrderDoc(raw: Record<string, unknown>): ProductionOrder {
    const copy = { ...raw } as Record<string, unknown>;
    delete copy.workspaceId;
    delete copy.updatedByUid;
    delete copy.serverCreatedAt;
    delete copy.serverUpdatedAt;
    return copy as unknown as ProductionOrder;
  }

  private fromRemoteMachineDoc(raw: Record<string, unknown>): MachineConfig {
    const copy = { ...raw } as Record<string, unknown>;
    delete copy.workspaceId;
    delete copy.serverCreatedAt;
    delete copy.serverUpdatedAt;
    return copy as unknown as MachineConfig;
  }

  private fromRemoteStaffDoc(raw: Record<string, unknown>): UserAccount {
    const copy = { ...raw } as Record<string, unknown>;
    delete copy.workspaceId;
    delete copy.serverCreatedAt;
    delete copy.serverUpdatedAt;
    return copy as unknown as UserAccount;
  }

  private deduplicateByDocId<T>(items: T[], getId: (item: T) => string): T[] {
    const seen = new Set<string>();
    const result: T[] = [];
    for (const item of items) {
      const docId = toSafeFirestoreId(getId(item));
      if (seen.has(docId)) continue;
      seen.add(docId);
      result.push(item);
    }
    return result;
  }

  // --- One-time Bootstrap (never inside onSnapshot) ---
  public async ensureWorkspaceBootstrapped(
    localOrders: ProductionOrder[],
    localMachines: MachineConfig[],
    localUsers: UserAccount[]
  ): Promise<void> {
    const currentUser = auth.currentUser;
    if (!currentUser || !this.isAdminUser) return;

    let sentinelExists = false;
    try {
      const sentinelSnap = await getDoc(doc(db, 'system', 'bootstrap'));
      sentinelExists = sentinelSnap.exists();
    } catch (err) {
      handleFirestoreError(err, OperationType.GET, 'system/bootstrap');
    }
    if (sentinelExists) {
      return;
    }

    // Check existing orders, machines, and staff_users so partial prior runs never overwrite serverCreatedAt
    let existingOrdersCount = 0;
    try {
      const existingOrdersSnap = await getDocs(
        query(collection(db, 'orders'), where('workspaceId', '==', WORKSPACE_ID), limit(2000))
      );
      existingOrdersCount = existingOrdersSnap.size;
      existingOrdersSnap.forEach((docSnap) => {
        const raw = docSnap.data() as Record<string, unknown>;
        this.knownRemoteOrderIds.add(docSnap.id);
        this.remoteOrderMeta.set(
          docSnap.id,
          this.extractRemoteMeta(raw, new Date().toISOString())
        );
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.LIST, 'orders');
    }

    try {
      const existingMachinesSnap = await getDocs(
        query(collection(db, 'machines'), where('workspaceId', '==', WORKSPACE_ID), limit(150))
      );
      existingMachinesSnap.forEach((docSnap) => {
        const raw = docSnap.data() as Record<string, unknown>;
        this.knownRemoteMachineIds.add(docSnap.id);
        this.remoteMachineCreatedAt.set(docSnap.id, raw.serverCreatedAt ?? null);
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.LIST, 'machines');
    }

    try {
      const existingStaffSnap = await getDocs(
        query(collection(db, 'staff_users'), where('workspaceId', '==', WORKSPACE_ID), limit(100))
      );
      existingStaffSnap.forEach((docSnap) => {
        const raw = docSnap.data() as Record<string, unknown>;
        this.knownRemoteStaffIds.add(docSnap.id);
        this.remoteStaffCreatedAt.set(docSnap.id, raw.serverCreatedAt ?? null);
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.LIST, 'staff_users');
    }

    if (existingOrdersCount === 0 && localOrders.length > 0) {
      const uniqueOrders = this.deduplicateByDocId(localOrders, (o) => o.id).filter(
        (o) => !this.knownRemoteOrderIds.has(toSafeFirestoreId(o.id))
      );
      if (uniqueOrders.length > 0) {
        try {
          const orderChunks = this.chunkArray(uniqueOrders, 350);
          for (const chunk of orderChunks) {
            const batch = writeBatch(db);
            for (const order of chunk) {
              const docId = toSafeFirestoreId(order.id);
              batch.set(
                doc(db, 'orders', docId),
                this.buildOrderPayload(order, currentUser.uid, undefined)
              );
            }
            await batch.commit();
            for (const order of chunk) {
              this.knownRemoteOrderIds.add(toSafeFirestoreId(order.id));
            }
          }
        } catch (err) {
          handleFirestoreError(err, OperationType.WRITE, 'orders');
        }
      }
    }

    const missingMachines = this.deduplicateByDocId(localMachines, (m) => m.id).filter(
      (m) => !this.knownRemoteMachineIds.has(toSafeFirestoreId(m.id))
    );
    if (missingMachines.length > 0) {
      try {
        const batch = writeBatch(db);
        for (const m of missingMachines) {
          const docId = toSafeFirestoreId(m.id);
          batch.set(doc(db, 'machines', docId), this.buildMachinePayload(m, undefined));
        }
        await batch.commit();
        for (const m of missingMachines) {
          this.knownRemoteMachineIds.add(toSafeFirestoreId(m.id));
        }
      } catch (err) {
        handleFirestoreError(err, OperationType.WRITE, 'machines');
      }
    }

    const missingUsers = this.deduplicateByDocId(localUsers, (u) => u.id).filter(
      (u) => !this.knownRemoteStaffIds.has(toSafeFirestoreId(u.id))
    );
    if (missingUsers.length > 0) {
      try {
        const batch = writeBatch(db);
        for (const u of missingUsers) {
          const docId = toSafeFirestoreId(u.id);
          batch.set(doc(db, 'staff_users', docId), this.buildStaffUserPayload(u, undefined));
        }
        await batch.commit();
        for (const u of missingUsers) {
          this.knownRemoteStaffIds.add(toSafeFirestoreId(u.id));
        }
      } catch (err) {
        handleFirestoreError(err, OperationType.WRITE, 'staff_users');
      }
    }

    try {
      await setDoc(doc(db, 'system', 'bootstrap'), {
        workspaceId: WORKSPACE_ID,
        initializedByUid: currentUser.uid,
        serverCreatedAt: serverTimestamp(),
        serverUpdatedAt: serverTimestamp()
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, 'system/bootstrap');
    }
  }

  public async syncLocalMissingOrdersToCloud(
    localOrders: ProductionOrder[],
    localMachines: MachineConfig[],
    localUsers: UserAccount[]
  ): Promise<{ ordersUploaded: number; machinesUploaded: number; usersUploaded: number }> {
    const currentUser = auth.currentUser;
    if (!currentUser || !this.isConnected()) {
      throw new Error('Debes conectar tu cuenta Google primero.');
    }

    let ordersUploaded = 0;
    let machinesUploaded = 0;
    let usersUploaded = 0;

    // Upload only local orders that are NOT yet known remotely
    const missingOrders = this.deduplicateByDocId(localOrders, (o) => o.id).filter((o) => {
      const docId = toSafeFirestoreId(o.id);
      return !this.knownRemoteOrderIds.has(docId) && !this.remoteOrderMeta.has(docId);
    });

    if (missingOrders.length > 0) {
      try {
        const chunks = this.chunkArray(missingOrders, 350);
        for (const chunk of chunks) {
          const batch = writeBatch(db);
          for (const order of chunk) {
            const docId = toSafeFirestoreId(order.id);
            batch.set(
              doc(db, 'orders', docId),
              this.buildOrderPayload(order, currentUser.uid, undefined)
            );
            ordersUploaded++;
          }
          await batch.commit();
          for (const order of chunk) {
            this.knownRemoteOrderIds.add(toSafeFirestoreId(order.id));
          }
        }
      } catch (err) {
        handleFirestoreError(err, OperationType.WRITE, 'orders');
      }
    }

    if (this.isAdminUser) {
      const missingMachines = this.deduplicateByDocId(localMachines, (m) => m.id).filter((m) => {
        const docId = toSafeFirestoreId(m.id);
        return !this.knownRemoteMachineIds.has(docId) && !this.remoteMachineCreatedAt.has(docId);
      });
      if (missingMachines.length > 0) {
        try {
          const batch = writeBatch(db);
          for (const m of missingMachines) {
            batch.set(
              doc(db, 'machines', toSafeFirestoreId(m.id)),
              this.buildMachinePayload(m, undefined)
            );
            machinesUploaded++;
          }
          await batch.commit();
          for (const m of missingMachines) {
            this.knownRemoteMachineIds.add(toSafeFirestoreId(m.id));
          }
        } catch (err) {
          handleFirestoreError(err, OperationType.WRITE, 'machines');
        }
      }

      const missingUsers = this.deduplicateByDocId(localUsers, (u) => u.id).filter((u) => {
        const docId = toSafeFirestoreId(u.id);
        return !this.knownRemoteStaffIds.has(docId) && !this.remoteStaffCreatedAt.has(docId);
      });
      if (missingUsers.length > 0) {
        try {
          const batch = writeBatch(db);
          for (const u of missingUsers) {
            batch.set(
              doc(db, 'staff_users', toSafeFirestoreId(u.id)),
              this.buildStaffUserPayload(u, undefined)
            );
            usersUploaded++;
          }
          await batch.commit();
          for (const u of missingUsers) {
            this.knownRemoteStaffIds.add(toSafeFirestoreId(u.id));
          }
        } catch (err) {
          handleFirestoreError(err, OperationType.WRITE, 'staff_users');
        }
      }
    }

    return { ordersUploaded, machinesUploaded, usersUploaded };
  }

  private chunkArray<T>(arr: T[], size: number): T[][] {
    const result: T[][] = [];
    for (let i = 0; i < arr.length; i += size) {
      result.push(arr.slice(i, i + size));
    }
    return result;
  }

  // --- Real-time Subscriptions ---
  private reportListenerError(
    error: unknown,
    path: string,
    onPermissionDenied?: (collectionPath: string, err: unknown) => void
  ) {
    if (!this.isConnected() || !auth.currentUser) {
      return;
    }
    const currentUser = auth.currentUser;
    const errInfo = {
      error: error instanceof Error ? error.message : String(error),
      operationType: OperationType.LIST,
      path,
      authInfo: {
        userId: currentUser?.uid,
        email: currentUser?.email,
        emailVerified: currentUser?.emailVerified,
        isAnonymous: currentUser?.isAnonymous,
        tenantId: currentUser?.tenantId,
        providerInfo:
          currentUser?.providerData.map((provider) => ({
            providerId: provider.providerId,
            displayName: provider.displayName,
            email: provider.email,
            photoUrl: provider.photoURL
          })) || []
      }
    };
    console.error('Firestore Error:', JSON.stringify(errInfo));
    const code = (error as { code?: string })?.code;
    if (code === 'permission-denied') {
      onPermissionDenied?.(path, error);
      return;
    }
    this.emitSyncError(error, path);
  }

  public subscribeWorkspace(callbacks: {
    onOrders: (orders: ProductionOrder[]) => void;
    onMachines: (machines: MachineConfig[]) => void;
    onStaffUsers: (users: UserAccount[]) => void;
    onTeamMembers?: (members: CloudTeamMember[]) => void;
    onJoinRequests?: (requests: CloudJoinRequest[]) => void;
    onPermissionDenied?: (collectionPath: string, error: unknown) => void;
  }): () => void {
    const unsubs: Unsubscribe[] = [];

    const ordersQuery = query(
      collection(db, 'orders'),
      where('workspaceId', '==', WORKSPACE_ID),
      limit(2000)
    );
    unsubs.push(
      onSnapshot(
        ordersQuery,
        (snapshot) => {
          const nextMeta = new Map<string, RemoteOrderMeta>();
          const nextKnownIds = new Set<string>();
          const orders: ProductionOrder[] = [];

          snapshot.forEach((docSnap) => {
            const raw = docSnap.data() as Record<string, unknown>;
            const prevMeta = this.remoteOrderMeta.get(docSnap.id);
            const isServerConfirmed =
              !docSnap.metadata.hasPendingWrites || raw.serverCreatedAt instanceof Timestamp;
            if (isServerConfirmed) {
              nextKnownIds.add(docSnap.id);
              const extracted = this.extractRemoteMeta(
                raw,
                prevMeta?.createdAt || new Date().toISOString()
              );
              if (!extracted.serverCreatedAt && prevMeta?.serverCreatedAt) {
                extracted.serverCreatedAt = prevMeta.serverCreatedAt;
              }
              nextMeta.set(docSnap.id, extracted);
            } else if (prevMeta) {
              nextKnownIds.add(docSnap.id);
              nextMeta.set(docSnap.id, prevMeta);
            }
            orders.push(this.fromRemoteOrderDoc(raw));
          });

          this.knownRemoteOrderIds = nextKnownIds;
          this.remoteOrderMeta = nextMeta;
          orders.sort(
            (a, b) => safeTimeMs(b.createdAt) - safeTimeMs(a.createdAt)
          );
          callbacks.onOrders(orders);
        },
        (error) => {
          this.reportListenerError(error, 'orders', callbacks.onPermissionDenied);
        }
      )
    );

    const machinesQuery = query(
      collection(db, 'machines'),
      where('workspaceId', '==', WORKSPACE_ID),
      limit(150)
    );
    unsubs.push(
      onSnapshot(
        machinesQuery,
        (snapshot) => {
          const nextCreatedAt = new Map<string, unknown>();
          const nextKnownIds = new Set<string>();
          const machines: MachineConfig[] = [];
          snapshot.forEach((docSnap) => {
            const raw = docSnap.data() as Record<string, unknown>;
            const prevCreatedAt = this.remoteMachineCreatedAt.get(docSnap.id);
            const isServerConfirmed =
              !docSnap.metadata.hasPendingWrites || raw.serverCreatedAt instanceof Timestamp;
            if (isServerConfirmed) {
              nextKnownIds.add(docSnap.id);
              nextCreatedAt.set(docSnap.id, raw.serverCreatedAt ?? prevCreatedAt ?? null);
            } else if (prevCreatedAt !== undefined) {
              nextKnownIds.add(docSnap.id);
              nextCreatedAt.set(docSnap.id, prevCreatedAt);
            }
            machines.push(this.fromRemoteMachineDoc(raw));
          });
          this.knownRemoteMachineIds = nextKnownIds;
          this.remoteMachineCreatedAt = nextCreatedAt;
          if (machines.length > 0) {
            callbacks.onMachines(machines);
          }
        },
        (error) => {
          this.reportListenerError(error, 'machines', callbacks.onPermissionDenied);
        }
      )
    );

    const staffQuery = query(
      collection(db, 'staff_users'),
      where('workspaceId', '==', WORKSPACE_ID),
      limit(100)
    );
    unsubs.push(
      onSnapshot(
        staffQuery,
        (snapshot) => {
          const nextCreatedAt = new Map<string, unknown>();
          const nextKnownIds = new Set<string>();
          const staff: UserAccount[] = [];
          snapshot.forEach((docSnap) => {
            const raw = docSnap.data() as Record<string, unknown>;
            const prevCreatedAt = this.remoteStaffCreatedAt.get(docSnap.id);
            const isServerConfirmed =
              !docSnap.metadata.hasPendingWrites || raw.serverCreatedAt instanceof Timestamp;
            if (isServerConfirmed) {
              nextKnownIds.add(docSnap.id);
              nextCreatedAt.set(docSnap.id, raw.serverCreatedAt ?? prevCreatedAt ?? null);
            } else if (prevCreatedAt !== undefined) {
              nextKnownIds.add(docSnap.id);
              nextCreatedAt.set(docSnap.id, prevCreatedAt);
            }
            staff.push(this.fromRemoteStaffDoc(raw));
          });
          this.knownRemoteStaffIds = nextKnownIds;
          this.remoteStaffCreatedAt = nextCreatedAt;
          if (staff.length > 0) {
            callbacks.onStaffUsers(staff);
          }
        },
        (error) => {
          this.reportListenerError(error, 'staff_users', callbacks.onPermissionDenied);
        }
      )
    );

    if (this.isAdminUser && callbacks.onTeamMembers) {
      const membersQuery = query(
        collection(db, 'team_members'),
        where('workspaceId', '==', WORKSPACE_ID),
        limit(100)
      );
      unsubs.push(
        onSnapshot(
          membersQuery,
          (snapshot) => {
            const members: CloudTeamMember[] = [];
            snapshot.forEach((docSnap) => {
              members.push(docSnap.data() as CloudTeamMember);
            });
            callbacks.onTeamMembers?.(members);
          },
          (error) => {
            this.reportListenerError(error, 'team_members', callbacks.onPermissionDenied);
          }
        )
      );
    }

    if (this.isAdminUser && callbacks.onJoinRequests) {
      const reqsQuery = query(
        collection(db, 'join_requests'),
        where('workspaceId', '==', WORKSPACE_ID),
        limit(100)
      );
      unsubs.push(
        onSnapshot(
          reqsQuery,
          (snapshot) => {
            const reqs: CloudJoinRequest[] = [];
            snapshot.forEach((docSnap) => {
              reqs.push(docSnap.data() as CloudJoinRequest);
            });
            callbacks.onJoinRequests?.(reqs);
          },
          (error) => {
            this.reportListenerError(error, 'join_requests', callbacks.onPermissionDenied);
          }
        )
      );
    }

    return () => {
      unsubs.forEach((u) => u());
    };
  }

  // --- Cloud Writes (triggered asynchronously by storageService) ---
  private extractRemoteMeta(raw: Record<string, unknown>, fallbackCreatedAt: string): RemoteOrderMeta {
    const rawServerCreatedAt = raw.serverCreatedAt;
    const serverCreatedAt =
      rawServerCreatedAt instanceof Timestamp ? rawServerCreatedAt : undefined;

    return {
      serverCreatedAt,
      rawId:
        typeof raw.id === 'string' &&
        raw.id.length >= 1 &&
        raw.id.length <= 128 &&
        utf8ByteLength(raw.id) <= 128
          ? raw.id
          : undefined,
      createdAt:
        typeof raw.createdAt === 'string' && raw.createdAt.length <= 64
          ? raw.createdAt
          : clampString(fallbackCreatedAt || new Date().toISOString(), 64),
      status: VALID_STATUSES.includes(raw.status as OrderOverallStatus)
        ? (raw.status as OrderOverallStatus)
        : undefined,
      unitPrice: typeof raw.unitPrice === 'number' ? raw.unitPrice : undefined,
      totalPrice: typeof raw.totalPrice === 'number' ? raw.totalPrice : undefined,
      currency: typeof raw.currency === 'string' ? raw.currency : undefined,
      remoteKeys: new Set(Object.keys(raw))
    };
  }

  private updateLocalOrderMetaFromPayload(
    docId: string,
    payload: Record<string, unknown>,
    order: ProductionOrder,
    existingMeta?: RemoteOrderMeta
  ) {
    const prevKeys = existingMeta?.remoteKeys ?? new Set<string>();
    const nextKeys = new Set<string>(prevKeys);
    for (const [k, v] of Object.entries(payload)) {
      if (v !== null && typeof v === 'object' && !isPlainObject(v) && !(v instanceof Timestamp)) {
        const ctorName = Object.getPrototypeOf(v)?.constructor?.name;
        if (typeof ctorName === 'string' && ctorName.includes('Delete')) {
          nextKeys.delete(k);
          continue;
        }
      }
      nextKeys.add(k);
    }
    this.knownRemoteOrderIds.add(docId);
    const hadFailure = this.failedWriteUpdatedAt.delete(docId);
    this.remoteOrderMeta.set(docId, {
      serverCreatedAt: existingMeta?.serverCreatedAt,
      rawId: existingMeta?.rawId || (typeof payload.id === 'string' ? payload.id : order.id),
      createdAt:
        existingMeta?.createdAt ||
        (typeof payload.createdAt === 'string' ? payload.createdAt : order.createdAt),
      status: VALID_STATUSES.includes(payload.status as OrderOverallStatus)
        ? (payload.status as OrderOverallStatus)
        : existingMeta?.status,
      unitPrice:
        typeof payload.unitPrice === 'number' ? payload.unitPrice : existingMeta?.unitPrice,
      totalPrice:
        typeof payload.totalPrice === 'number' ? payload.totalPrice : existingMeta?.totalPrice,
      currency:
        typeof payload.currency === 'string' ? payload.currency : existingMeta?.currency,
      remoteKeys: nextKeys
    });
    if (hadFailure) {
      this.emitSyncState();
    }
  }

  private async upsertOrderInternal(order: ProductionOrder): Promise<void> {
    if (!this.isConnected() || !auth.currentUser) return;
    const uid = auth.currentUser.uid;
    const docId = toSafeFirestoreId(order.id);
    const path = `orders/${docId}`;
    const docRef = doc(db, 'orders', docId);
    let lastStep = 'init';
    const stepTrail: string[] = [];
    let lastServerRaw: Record<string, unknown> | undefined;
    let lastPayloadForDiagnostics: Record<string, unknown> | undefined;

    const recordStep = (step: string) => {
      lastStep = step;
      stepTrail.push(step);
    };

    try {
      let existsRemotely =
        this.knownRemoteOrderIds.has(docId) || this.remoteOrderMeta.has(docId);
      if (!existsRemotely) {
        recordStep('getDoc');
        const snap = await getDoc(docRef);
        existsRemotely = snap.exists();
        if (existsRemotely) {
          lastServerRaw = snap.data() as Record<string, unknown>;
          this.knownRemoteOrderIds.add(docId);
          this.remoteOrderMeta.set(
            docId,
            this.extractRemoteMeta(lastServerRaw, order.createdAt)
          );
        }
      }

      if (existsRemotely) {
        const existingMeta = this.remoteOrderMeta.get(docId);
        if (!this.isAdminUser && existingMeta?.status === 'entregada') {
          this.emitSyncError(
            new Error('Solo un administrador en la nube puede modificar una orden ya entregada.'),
            order.id
          );
          return;
        }
        try {
          recordStep('updateDoc');
          const updatePayload = this.buildOrderUpdatePayload(order, uid, existingMeta);
          lastPayloadForDiagnostics = updatePayload;
          await updateDoc(docRef, updatePayload);
          this.updateLocalOrderMetaFromPayload(docId, updatePayload, order, existingMeta);
          return;
        } catch (updateErr: unknown) {
          const code = (updateErr as { code?: string })?.code;
          const updateErrMsg = updateErr instanceof Error ? updateErr.message : String(updateErr);
          if (code === 'not-found') {
            recordStep('create_after_not_found');
            this.knownRemoteOrderIds.delete(docId);
            this.remoteOrderMeta.delete(docId);
            lastServerRaw = undefined;
            const freshPayload = this.buildOrderPayload(order, uid, undefined);
            lastPayloadForDiagnostics = freshPayload;
            await setDoc(docRef, freshPayload);
            this.updateLocalOrderMetaFromPayload(docId, freshPayload, order, undefined);
            return;
          }
          if (code === 'permission-denied') {
            recordStep('getDocFromServer_after_update_denied');
            const serverSnap = await getDocFromServer(docRef);
            if (!serverSnap.exists()) {
              recordStep('create_after_server_missing');
              this.knownRemoteOrderIds.delete(docId);
              this.remoteOrderMeta.delete(docId);
              lastServerRaw = undefined;
              const freshPayload = this.buildOrderPayload(order, uid, undefined);
              lastPayloadForDiagnostics = freshPayload;
              await setDoc(docRef, freshPayload);
              this.updateLocalOrderMetaFromPayload(docId, freshPayload, order, undefined);
              return;
            }
            lastServerRaw = serverSnap.data() as Record<string, unknown>;
            const serverMeta = this.extractRemoteMeta(lastServerRaw, order.createdAt);
            this.remoteOrderMeta.set(docId, serverMeta);

            if (!this.isAdminUser && serverMeta.status === 'entregada') {
              this.emitSyncError(
                new Error('Solo un administrador en la nube puede modificar una orden ya entregada.'),
                order.id
              );
              return;
            }

            const hasExtraServerKeys = Object.keys(lastServerRaw).some(
              (k) => !ALLOWED_ORDER_PAYLOAD_KEYS.has(k)
            );
            const hasValidCoreImmutables =
              lastServerRaw.workspaceId === WORKSPACE_ID &&
              typeof lastServerRaw.id === 'string' &&
              lastServerRaw.id.length >= 1 &&
              lastServerRaw.id.length <= 128 &&
              typeof lastServerRaw.createdAt === 'string' &&
              lastServerRaw.createdAt.length <= 64;
            const needsServerCreatedAtRepair = !(lastServerRaw.serverCreatedAt instanceof Timestamp);

            let retryErrDetail = '';
            if (!hasExtraServerKeys && hasValidCoreImmutables) {
              try {
                recordStep(
                  needsServerCreatedAtRepair
                    ? 'retry_updateDoc_repair_serverCreatedAt'
                    : 'retry_updateDoc_with_serverMeta'
                );
                const retryUpdatePayload = this.buildOrderUpdatePayload(
                  order,
                  uid,
                  serverMeta,
                  needsServerCreatedAtRepair
                );
                lastPayloadForDiagnostics = retryUpdatePayload;
                await updateDoc(docRef, retryUpdatePayload);
                this.updateLocalOrderMetaFromPayload(docId, retryUpdatePayload, order, serverMeta);
                return;
              } catch (retryErr: unknown) {
                const retryCode = (retryErr as { code?: string })?.code;
                const retryMsg = retryErr instanceof Error ? retryErr.message : String(retryErr);
                retryErrDetail = `; retryUpdateErr=${retryCode ?? 'unknown'}:${retryMsg}`;
                if (!this.isAdminUser || retryCode !== 'permission-denied') {
                  throw retryErr;
                }
              }
            }

            if (this.isAdminUser) {
              recordStep('admin_overwrite_setDoc');
              const repairPayload = this.buildOrderPayload(order, uid, serverMeta);
              lastPayloadForDiagnostics = repairPayload;
              try {
                await setDoc(docRef, repairPayload);
                this.updateLocalOrderMetaFromPayload(docId, repairPayload, order, serverMeta);
                return;
              } catch (overwriteErr: unknown) {
                const overwriteMsg =
                  overwriteErr instanceof Error ? overwriteErr.message : String(overwriteErr);
                throw new Error(
                  `${overwriteMsg} (priorUpdateErr=${code}:${updateErrMsg}${retryErrDetail})`
                );
              }
            }
          }
          throw updateErr;
        }
      } else {
        try {
          recordStep('create_setDoc');
          const freshPayload = this.buildOrderPayload(order, uid, undefined);
          lastPayloadForDiagnostics = freshPayload;
          await setDoc(docRef, freshPayload);
          this.updateLocalOrderMetaFromPayload(docId, freshPayload, order, undefined);
          return;
        } catch (createErr: unknown) {
          const code = (createErr as { code?: string })?.code;
          if (code === 'permission-denied') {
            recordStep('getDocFromServer_after_create_denied');
            const serverSnap = await getDocFromServer(docRef);
            if (serverSnap.exists()) {
              lastServerRaw = serverSnap.data() as Record<string, unknown>;
              this.knownRemoteOrderIds.add(docId);
              const serverMeta = this.extractRemoteMeta(lastServerRaw, order.createdAt);
              this.remoteOrderMeta.set(docId, serverMeta);
              const needsServerCreatedAtRepair = !(
                lastServerRaw.serverCreatedAt instanceof Timestamp
              );
              try {
                recordStep(
                  needsServerCreatedAtRepair
                    ? 'retry_updateDoc_repair_serverCreatedAt'
                    : 'retry_updateDoc'
                );
                const retryPayload = this.buildOrderUpdatePayload(
                  order,
                  uid,
                  serverMeta,
                  needsServerCreatedAtRepair
                );
                lastPayloadForDiagnostics = retryPayload;
                await updateDoc(docRef, retryPayload);
                this.updateLocalOrderMetaFromPayload(docId, retryPayload, order, serverMeta);
                return;
              } catch (retryUpdateErr: unknown) {
                if (this.isAdminUser) {
                  recordStep('admin_overwrite_setDoc_after_create_denied');
                  const repairPayload = this.buildOrderPayload(order, uid, serverMeta);
                  lastPayloadForDiagnostics = repairPayload;
                  await setDoc(docRef, repairPayload);
                  this.updateLocalOrderMetaFromPayload(docId, repairPayload, order, serverMeta);
                  return;
                }
                throw retryUpdateErr;
              }
            }
          }
          throw createErr;
        }
      }
    } catch (err) {
      this.failedWriteUpdatedAt.set(docId, order.updatedAt || new Date().toISOString());
      this.emitSyncState();
      const diagPayload =
        lastPayloadForDiagnostics ?? this.buildOrderPayload(order, uid, this.remoteOrderMeta.get(docId));
      const issues = diagnoseOrderPayload(diagPayload, uid, lastServerRaw);
      const summary = buildCompactDiagSummary(diagPayload);
      const baseMsg = err instanceof Error ? err.message : String(err);
      const wrappedErr = new Error(
        `${baseMsg} [step=${lastStep}, trail=${stepTrail.join('>')}, admin=${this.isAdminUser}, serverExists=${Boolean(lastServerRaw)}, issues=${issues.join(';') || 'none'}, ${summary}]`
      );
      this.emitSyncError(wrappedErr, order.id);
      handleFirestoreError(wrappedErr, OperationType.WRITE, path);
    }
  }

  public async upsertOrder(order: ProductionOrder): Promise<void> {
    if (!this.isConnected() || !auth.currentUser) return;
    const docId = toSafeFirestoreId(order.id);
    if (order.updatedAt) {
      this.pendingWriteUpdatedAt.set(docId, order.updatedAt);
    }
    const prev = this.orderWriteQueues.get(docId) ?? Promise.resolve();
    const next = prev.catch(() => undefined).then(() => this.upsertOrderInternal(order));
    this.orderWriteQueues.set(docId, next);
    this.emitSyncState();
    try {
      await next;
    } finally {
      if (this.orderWriteQueues.get(docId) === next) {
        this.orderWriteQueues.delete(docId);
        if (this.pendingWriteUpdatedAt.get(docId) === order.updatedAt) {
          this.pendingWriteUpdatedAt.delete(docId);
        }
        this.emitSyncState();
      }
    }
  }

  public async upsertOrdersBatch(orders: ProductionOrder[]): Promise<void> {
    if (!this.isConnected() || !auth.currentUser || orders.length === 0) return;
    const uid = auth.currentUser.uid;
    const uniqueOrders = this.deduplicateByDocId(orders, (o) => o.id);
    const batchDocIds = uniqueOrders.map((o) => toSafeFirestoreId(o.id));
    batchDocIds.forEach((id) => this.batchPendingOrderIds.add(id));
    this.emitSyncState();
    const chunks = this.chunkArray(uniqueOrders, 100);
    const committedDocIds = new Set<string>();
    try {
      for (const chunk of chunks) {
        // Resolve existence for any IDs not yet tracked locally
        const unknownOrders = chunk.filter((o) => {
          const docId = toSafeFirestoreId(o.id);
          return !this.knownRemoteOrderIds.has(docId) && !this.remoteOrderMeta.has(docId);
        });
        if (unknownOrders.length > 0) {
          await Promise.all(
            unknownOrders.map(async (o) => {
              const docId = toSafeFirestoreId(o.id);
              const snap = await getDoc(doc(db, 'orders', docId));
              if (
                snap.exists() &&
                (!snap.metadata.fromCache || snap.data()?.serverCreatedAt instanceof Timestamp)
              ) {
                this.knownRemoteOrderIds.add(docId);
                this.remoteOrderMeta.set(
                  docId,
                  this.extractRemoteMeta(snap.data() as Record<string, unknown>, o.createdAt)
                );
              }
            })
          );
        }

        const batch = writeBatch(db);
        const batchPayloads = new Map<string, { payload: Record<string, unknown>; meta?: RemoteOrderMeta }>();
        let skippedDeliveredCount = 0;
        let hasBatchOps = false;
        for (const order of chunk) {
          const docId = toSafeFirestoreId(order.id);
          const docRef = doc(db, 'orders', docId);
          if (this.knownRemoteOrderIds.has(docId) || this.remoteOrderMeta.has(docId)) {
            const existingMeta = this.remoteOrderMeta.get(docId);
            if (!this.isAdminUser && existingMeta?.status === 'entregada') {
              skippedDeliveredCount++;
              continue;
            }
            const payload = this.buildOrderUpdatePayload(order, uid, existingMeta);
            batchPayloads.set(docId, { payload, meta: existingMeta });
            batch.update(docRef, payload);
            hasBatchOps = true;
          } else {
            const payload = this.buildOrderPayload(order, uid, undefined);
            batchPayloads.set(docId, { payload, meta: undefined });
            batch.set(docRef, payload);
            hasBatchOps = true;
          }
        }
        if (skippedDeliveredCount > 0) {
          this.emitSyncError(
            new Error(`${skippedDeliveredCount} orden(es) entregada(s) omitida(s): solo un administrador puede editarlas.`),
            'lote de órdenes'
          );
        }
        if (!hasBatchOps) continue;
        try {
          await batch.commit();
          for (const order of chunk) {
            const docId = toSafeFirestoreId(order.id);
            committedDocIds.add(docId);
            const entry = batchPayloads.get(docId);
            if (entry) {
              this.updateLocalOrderMetaFromPayload(docId, entry.payload, order, entry.meta);
            } else {
              this.knownRemoteOrderIds.add(docId);
              this.failedWriteUpdatedAt.delete(docId);
            }
          }
        } catch (batchErr: unknown) {
          const code = (batchErr as { code?: string })?.code;
          if (code === 'permission-denied' || code === 'not-found') {
            let firstErr: unknown = null;
            for (const order of chunk) {
              try {
                await this.upsertOrder(order);
                committedDocIds.add(toSafeFirestoreId(order.id));
              } catch (itemErr) {
                if (!firstErr) firstErr = itemErr;
              }
            }
            if (firstErr) {
              throw firstErr;
            }
          } else {
            for (const order of chunk) {
              const docId = toSafeFirestoreId(order.id);
              this.failedWriteUpdatedAt.set(docId, order.updatedAt || new Date().toISOString());
            }
            throw batchErr;
          }
        }
      }
    } catch (err) {
      for (const order of uniqueOrders) {
        const docId = toSafeFirestoreId(order.id);
        if (!committedDocIds.has(docId)) {
          this.failedWriteUpdatedAt.set(docId, order.updatedAt || new Date().toISOString());
        }
      }
      this.emitSyncState();
      const errMsg = err instanceof Error ? err.message : String(err);
      let isAlreadyWrapped = false;
      try {
        const parsed = JSON.parse(errMsg) as { operationType?: unknown; authInfo?: unknown };
        isAlreadyWrapped = Boolean(parsed && parsed.operationType && parsed.authInfo);
      } catch {
        isAlreadyWrapped = false;
      }
      if (isAlreadyWrapped) {
        throw err;
      }
      this.emitSyncError(err, 'lote de órdenes');
      handleFirestoreError(err, OperationType.WRITE, 'orders');
    } finally {
      batchDocIds.forEach((id) => this.batchPendingOrderIds.delete(id));
      this.emitSyncState();
    }
  }

  public async deleteOrder(orderId: string): Promise<void> {
    if (!this.isConnected()) return;
    if (!this.isAdminUser) {
      this.emitSyncError(
        new Error('Solo un administrador en la nube puede eliminar órdenes para otros usuarios.'),
        orderId
      );
      return;
    }
    const docId = toSafeFirestoreId(orderId);
    const path = `orders/${docId}`;
    try {
      await deleteDoc(doc(db, 'orders', docId));
      this.knownRemoteOrderIds.delete(docId);
      this.remoteOrderMeta.delete(docId);
      this.failedWriteUpdatedAt.delete(docId);
      this.pendingWriteUpdatedAt.delete(docId);
      this.emitSyncState();
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, path);
    }
  }

  public async replaceAllOrders(orders: ProductionOrder[]): Promise<void> {
    if (!this.isConnected() || !auth.currentUser) return;
    if (!this.isAdminUser) {
      this.emitSyncError(
        new Error('Solo un administrador en la nube puede reemplazar todas las órdenes.'),
        'órdenes'
      );
      return;
    }
    try {
      const existingSnap = await getDocs(
        query(collection(db, 'orders'), where('workspaceId', '==', WORKSPACE_ID), limit(2000))
      );
      const existingIds = existingSnap.docs.map((d) => d.id);
      const delChunks = this.chunkArray(existingIds, 350);
      for (const chunk of delChunks) {
        const batch = writeBatch(db);
        for (const id of chunk) {
          batch.delete(doc(db, 'orders', id));
        }
        await batch.commit();
      }
      this.knownRemoteOrderIds.clear();
      this.remoteOrderMeta.clear();
      this.failedWriteUpdatedAt.clear();
      this.pendingWriteUpdatedAt.clear();

      if (orders.length > 0) {
        await this.upsertOrdersBatch(orders);
      }
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, 'orders');
    }
  }

  public async upsertMachine(machine: MachineConfig): Promise<void> {
    if (!this.isConnected()) return;
    if (!this.isAdminUser) {
      this.emitSyncError(
        new Error('Solo un administrador en la nube puede sincronizar cambios de máquinas.'),
        machine.name || machine.id
      );
      return;
    }
    const docId = toSafeFirestoreId(machine.id);
    const path = `machines/${docId}`;
    const docRef = doc(db, 'machines', docId);
    try {
      let existsRemotely =
        this.knownRemoteMachineIds.has(docId) || this.remoteMachineCreatedAt.has(docId);
      if (!existsRemotely) {
        const snap = await getDoc(docRef);
        existsRemotely = snap.exists();
        if (existsRemotely) {
          this.knownRemoteMachineIds.add(docId);
          this.remoteMachineCreatedAt.set(docId, snap.data()?.serverCreatedAt ?? null);
        }
      }

      if (existsRemotely) {
        try {
          await updateDoc(docRef, this.buildMachineUpdatePayload(machine));
          this.knownRemoteMachineIds.add(docId);
          return;
        } catch (updateErr: unknown) {
          if ((updateErr as { code?: string })?.code === 'not-found') {
            await setDoc(docRef, this.buildMachinePayload(machine, undefined));
            this.knownRemoteMachineIds.add(docId);
            return;
          }
          throw updateErr;
        }
      } else {
        await setDoc(docRef, this.buildMachinePayload(machine, undefined));
        this.knownRemoteMachineIds.add(docId);
      }
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, path);
    }
  }

  public async deleteMachine(machineId: string): Promise<void> {
    if (!this.isConnected()) return;
    if (!this.isAdminUser) {
      this.emitSyncError(
        new Error('Solo un administrador en la nube puede eliminar máquinas para otros usuarios.'),
        machineId
      );
      return;
    }
    const docId = toSafeFirestoreId(machineId);
    const path = `machines/${docId}`;
    try {
      await deleteDoc(doc(db, 'machines', docId));
      this.knownRemoteMachineIds.delete(docId);
      this.remoteMachineCreatedAt.delete(docId);
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, path);
    }
  }

  public async replaceAllMachines(machines: MachineConfig[]): Promise<void> {
    if (!this.isConnected()) return;
    if (!this.isAdminUser) {
      this.emitSyncError(
        new Error('Solo un administrador en la nube puede actualizar el catálogo de máquinas.'),
        'máquinas'
      );
      return;
    }
    try {
      const existingSnap = await getDocs(
        query(collection(db, 'machines'), where('workspaceId', '==', WORKSPACE_ID), limit(150))
      );
      const uniqueMachines = this.deduplicateByDocId(machines, (m) => m.id);
      const batch = writeBatch(db);
      const nextIds = new Set(uniqueMachines.map((m) => toSafeFirestoreId(m.id)));
      const existingRemoteIds = new Set<string>();
      existingSnap.forEach((docSnap) => {
        const raw = docSnap.data() as Record<string, unknown>;
        existingRemoteIds.add(docSnap.id);
        this.knownRemoteMachineIds.add(docSnap.id);
        this.remoteMachineCreatedAt.set(docSnap.id, raw.serverCreatedAt ?? null);
        if (!nextIds.has(docSnap.id)) {
          batch.delete(docSnap.ref);
        }
      });
      for (const m of uniqueMachines) {
        const docId = toSafeFirestoreId(m.id);
        const docRef = doc(db, 'machines', docId);
        if (existingRemoteIds.has(docId)) {
          batch.update(docRef, this.buildMachineUpdatePayload(m));
        } else {
          batch.set(docRef, this.buildMachinePayload(m, undefined));
        }
      }
      await batch.commit();
      this.knownRemoteMachineIds = nextIds;
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, 'machines');
    }
  }

  public async upsertStaffUser(user: UserAccount): Promise<void> {
    if (!this.isConnected()) return;
    if (!this.isAdminUser) {
      this.emitSyncError(
        new Error('Solo un administrador en la nube puede sincronizar cambios de usuarios.'),
        user.fullName || user.username
      );
      return;
    }
    const docId = toSafeFirestoreId(user.id);
    const path = `staff_users/${docId}`;
    const docRef = doc(db, 'staff_users', docId);
    try {
      let existsRemotely =
        this.knownRemoteStaffIds.has(docId) || this.remoteStaffCreatedAt.has(docId);
      if (!existsRemotely) {
        const snap = await getDoc(docRef);
        existsRemotely = snap.exists();
        if (existsRemotely) {
          this.knownRemoteStaffIds.add(docId);
          this.remoteStaffCreatedAt.set(docId, snap.data()?.serverCreatedAt ?? null);
        }
      }

      if (existsRemotely) {
        try {
          await updateDoc(docRef, this.buildStaffUserUpdatePayload(user));
          this.knownRemoteStaffIds.add(docId);
          return;
        } catch (updateErr: unknown) {
          if ((updateErr as { code?: string })?.code === 'not-found') {
            await setDoc(docRef, this.buildStaffUserPayload(user, undefined));
            this.knownRemoteStaffIds.add(docId);
            return;
          }
          throw updateErr;
        }
      } else {
        await setDoc(docRef, this.buildStaffUserPayload(user, undefined));
        this.knownRemoteStaffIds.add(docId);
      }
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, path);
    }
  }

  public async deleteStaffUser(userId: string): Promise<void> {
    if (!this.isConnected()) return;
    if (!this.isAdminUser) {
      this.emitSyncError(
        new Error('Solo un administrador en la nube puede eliminar usuarios para otros usuarios.'),
        userId
      );
      return;
    }
    const docId = toSafeFirestoreId(userId);
    const path = `staff_users/${docId}`;
    try {
      await deleteDoc(doc(db, 'staff_users', docId));
      this.knownRemoteStaffIds.delete(docId);
      this.remoteStaffCreatedAt.delete(docId);
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, path);
    }
  }
}

export const cloudSyncService = new CloudSyncService();
