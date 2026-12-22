/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState, useEffect, useRef } from 'react';
import confetti from 'canvas-confetti';
import {
  ListOrdered,
  Kanban,
  Wrench,
  BarChart3,
  FileSpreadsheet,
  Plus,
  RefreshCw,
  Bell,
  CheckCircle2,
  AlertTriangle,
  RotateCcw
} from 'lucide-react';
import { onAuthStateChanged, type User } from 'firebase/auth';
import {
  auth,
  signInWithGoogle,
  signOutGoogle,
  isBootstrappedAdminUser
} from './firebase';
import {
  cloudSyncService,
  type CloudTeamMember,
  type CloudJoinRequest,
  type CloudSyncState
} from './services/cloudSyncService';
import { ProductionOrder, UserAccount, ProcessStageId, StageStatus, OrderPriority, OrderOverallStatus } from './types';
import { storageService } from './services/storageService';
import {
  getUserPermissions,
  canAccessPriceList,
  canAccessClientOrders,
  canAccessOrderList,
  getDefaultTabForUser,
  isSalesRole
} from './utils/permissions';
import { ParsedPriceItem, isOrderModified } from './services/excelService';
import { Navbar } from './components/Navbar';
import { CloudConnectScreen } from './components/CloudConnectScreen';
import { LoginModal } from './components/LoginModal';
import { OrderListView } from './components/OrderListView';
import { ClientOrdersView } from './components/ClientOrdersView';
import { KanbanView } from './components/KanbanView';
import { OperatorStationView } from './components/OperatorStationView';
import { PriceListView } from './components/PriceListView';
import { StageUpdateModal } from './components/StageUpdateModal';
import { OrderModal } from './components/OrderModal';
import { OrderTravelerModal } from './components/OrderTravelerModal';
import { ExcelImportModal } from './components/ExcelImportModal';
import { UserManagementModal } from './components/UserManagementModal';
import { ClearDataModal } from './components/ClearDataModal';
import { ConfirmModal } from './components/ConfirmModal';

export default function App() {
  const [orders, setOrders] = useState<ProductionOrder[]>(() => storageService.getOrders());
  const [users, setUsers] = useState<UserAccount[]>(() => storageService.getUsers());
  const [currentUser, setCurrentUser] = useState<UserAccount | null>(() => {
    const loadedUsers = storageService.getUsers();
    const currentSession = storageService.getSession();
    if (currentSession) {
      const match = loadedUsers.find((u) => u.username === currentSession.username || u.id === currentSession.id);
      if (match) return match;
    }
    return null;
  });
  const [currentTab, setCurrentTab] = useState<'list' | 'clients' | 'kanban' | 'operator' | 'prices'>(() =>
    getDefaultTabForUser(storageService.getSession())
  );
  const [lastSyncTime, setLastSyncTime] = useState<Date>(new Date());
  const [liveToast, setLiveToast] = useState<{ message: string; timestamp: number } | null>(null);

  // Cloud Auth & Real-Time Firestore State
  const [authUser, setAuthUser] = useState<User | null>(null);
  const [cloudStatus, setCloudStatus] = useState<'loading' | 'unauthenticated' | 'unauthorized' | 'connected'>('loading');
  const [cloudAccessLevel, setCloudAccessLevel] = useState<'admin' | 'member' | null>(null);
  const [hasPendingJoinRequest, setHasPendingJoinRequest] = useState(false);
  const [cloudAuthBusy, setCloudAuthBusy] = useState(false);
  const [cloudAuthError, setCloudAuthError] = useState<string | null>(null);
  const [teamMembers, setTeamMembers] = useState<CloudTeamMember[]>([]);
  const [joinRequests, setJoinRequests] = useState<CloudJoinRequest[]>([]);
  const [syncState, setSyncState] = useState<CloudSyncState>(() => cloudSyncService.getSyncState());
  const lastAutoRetryRef = useRef<number>(0);

  // Modals
  const [isLoginModalOpen, setIsLoginModalOpen] = useState(() => !storageService.getSession());
  const [isImportModalOpen, setIsImportModalOpen] = useState(false);
  const [isOrderModalOpen, setIsOrderModalOpen] = useState(false);
  const [orderToEdit, setOrderToEdit] = useState<ProductionOrder | null>(null);
  const [isStageModalOpen, setIsStageModalOpen] = useState(false);
  const [selectedOrderForStage, setSelectedOrderForStage] = useState<ProductionOrder | null>(null);
  const [selectedStageId, setSelectedStageId] = useState<ProcessStageId | undefined>(undefined);
  const [isTravelerModalOpen, setIsTravelerModalOpen] = useState(false);
  const [selectedOrderForTraveler, setSelectedOrderForTraveler] = useState<ProductionOrder | null>(null);
  const [isUserModalOpen, setIsUserModalOpen] = useState(false);
  const [userModalInitialTab, setUserModalInitialTab] = useState<'users' | 'machines' | 'cloud'>('users');
  const [isClearDataModalOpen, setIsClearDataModalOpen] = useState(false);
  const [isResetDemoConfirmOpen, setIsResetDemoConfirmOpen] = useState(false);
  const hasLoadedInitialRemoteOrdersRef = useRef(false);
  const lastRemoteHistoryIdsRef = useRef<Map<string, string>>(new Map());
  const unsubWorkspaceRef = useRef<(() => void) | null>(null);
  const cloudStatusRef = useRef(cloudStatus);
  cloudStatusRef.current = cloudStatus;
  const cloudAccessLevelRef = useRef(cloudAccessLevel);
  cloudAccessLevelRef.current = cloudAccessLevel;

  const activateCloudSession = async (user: User, accessLevel: 'admin' | 'member') => {
    const isAdmin = accessLevel === 'admin';
    cloudSyncService.setCloudState(true, isAdmin);
    setCloudAccessLevel(accessLevel);

    if (isAdmin) {
      await cloudSyncService.ensureWorkspaceBootstrapped(
        storageService.getOrders(),
        storageService.getMachines(),
        storageService.getUsers()
      );
    }

    setCloudStatus('connected');
  };

  // Monitor Google Firebase Authentication
  useEffect(() => {
    let cancelled = false;
    let unsubOwnMember: (() => void) | null = null;

    const unsubAuth = onAuthStateChanged(auth, async (user) => {
      if (unsubOwnMember) {
        unsubOwnMember();
        unsubOwnMember = null;
      }

      if (cancelled) return;
      setCloudAuthError(null);

      if (!user) {
        cloudSyncService.setCloudState(false, false);
        setAuthUser(null);
        setCloudAccessLevel(null);
        setTeamMembers([]);
        setJoinRequests([]);
        setHasPendingJoinRequest(false);
        setCloudStatus('unauthenticated');
        return;
      }

      setAuthUser(user);
      setCloudStatus('loading');

      try {
        const res = await cloudSyncService.checkUserAuthorization(user);
        if (cancelled) return;

        if (res.authorized && res.accessLevel) {
          await activateCloudSession(user, res.accessLevel);
        } else {
          cloudSyncService.setCloudState(false, false);
          setCloudAccessLevel(null);
          setCloudStatus('unauthorized');
          const pending = await cloudSyncService.hasPendingJoinRequest(user.uid);
          if (!cancelled) setHasPendingJoinRequest(pending);
        }

        // Continuously monitor membership changes (approval, role update, pause, or revocation)
        if (!cancelled && !isBootstrappedAdminUser(user)) {
          unsubOwnMember = cloudSyncService.subscribeOwnMembership(user.uid, (member) => {
            if (cancelled) return;
            if (member && member.active === true && member.workspaceId === 'rf-impresiones') {
              const level: 'admin' | 'member' = member.accessLevel === 'admin' ? 'admin' : 'member';
              if (
                cloudStatusRef.current !== 'connected' ||
                cloudAccessLevelRef.current !== level
              ) {
                void activateCloudSession(user, level).catch((err) => {
                  if (!cancelled) {
                    setCloudAuthError(
                      err instanceof Error ? err.message : 'Error al inicializar sincronización en la nube.'
                    );
                    setCloudStatus('unauthenticated');
                  }
                });
              }
            } else if (cloudStatusRef.current === 'connected') {
              if (unsubWorkspaceRef.current) {
                unsubWorkspaceRef.current();
                unsubWorkspaceRef.current = null;
              }
              cloudSyncService.setCloudState(false, false);
              setCloudAccessLevel(null);
              setTeamMembers([]);
              setJoinRequests([]);
              setCloudStatus('unauthorized');
              setLiveToast({
                message: '⚠️ Tu acceso compartido en la nube fue pausado o revocado por administración.',
                timestamp: Date.now()
              });
              void cloudSyncService.hasPendingJoinRequest(user.uid).then((pending) => {
                if (!cancelled) setHasPendingJoinRequest(pending);
              });
            }
          });
        }
      } catch (err) {
        if (!cancelled) {
          let message = err instanceof Error ? err.message : 'Error al verificar acceso en la nube.';
          try {
            const parsed = JSON.parse(message) as { error?: string; path?: string };
            if (parsed && typeof parsed.error === 'string') {
              message = parsed.path
                ? `No se pudo sincronizar (${parsed.path}): ${parsed.error}`
                : parsed.error;
            }
          } catch {
            // Keep plain string message
          }
          setCloudAuthError(message);
          setCloudStatus('unauthenticated');
        }
      }
    });

    return () => {
      cancelled = true;
      if (unsubOwnMember) unsubOwnMember();
      unsubAuth();
    };
  }, []);

  // Subscribe to Firestore real-time collections once authorized
  useEffect(() => {
    if (cloudStatus !== 'connected' || !authUser) return;

    hasLoadedInitialRemoteOrdersRef.current = false;
    lastRemoteHistoryIdsRef.current = new Map(
      storageService.getOrders().map((o) => [o.id, o.history?.[0]?.id || ''])
    );

    const unsubscribeCloud = cloudSyncService.subscribeWorkspace({
      onOrders: (remoteOrders) => {
        if (hasLoadedInitialRemoteOrdersRef.current) {
          for (const ro of remoteOrders) {
            const latestEntry = ro.history?.[0];
            if (!latestEntry) continue;
            const prevId = lastRemoteHistoryIdsRef.current.get(ro.id);
            if (prevId !== latestEntry.id && !cloudSyncService.isOrderWritePending(ro.id)) {
              setLiveToast({
                message: `🔄 Tiempo real · ${latestEntry.userName}: ${latestEntry.action}`,
                timestamp: Date.now()
              });
              break;
            }
          }
        }
        hasLoadedInitialRemoteOrdersRef.current = true;
        lastRemoteHistoryIdsRef.current = new Map(
          remoteOrders.map((o) => [o.id, o.history?.[0]?.id || ''])
        );

        storageService.applyRemoteOrders(remoteOrders);
        setSelectedOrderForStage((prev) =>
          prev ? remoteOrders.find((o) => o.id === prev.id) || prev : null
        );
        setSelectedOrderForTraveler((prev) =>
          prev ? remoteOrders.find((o) => o.id === prev.id) || prev : null
        );
      },
      onMachines: (remoteMachines) => {
        storageService.applyRemoteMachines(remoteMachines);
      },
      onStaffUsers: (remoteUsers) => {
        storageService.applyRemoteUsers(remoteUsers);
        setUsers(remoteUsers);
        setCurrentUser((prev) => {
          if (!prev) return null;
          const updated = remoteUsers.find((u) => u.id === prev.id || u.username === prev.username);
          if (updated) {
            storageService.setSession(updated);
            return updated;
          }
          return prev;
        });
      },
      onTeamMembers: (members) => {
        setTeamMembers(members);
      },
      onJoinRequests: (requests) => {
        setJoinRequests(requests);
      },
      onPermissionDenied: () => {
        void cloudSyncService.checkUserAuthorization(authUser).then((res) => {
          if (!res.authorized || !res.accessLevel) {
            if (unsubWorkspaceRef.current) {
              unsubWorkspaceRef.current();
              unsubWorkspaceRef.current = null;
            }
            cloudSyncService.setCloudState(false, false);
            setCloudAccessLevel(null);
            setTeamMembers([]);
            setJoinRequests([]);
            setCloudStatus('unauthorized');
            setLiveToast({
              message: '⚠️ Permisos actualizados: tu cuenta requiere autorización vigente del administrador.',
              timestamp: Date.now()
            });
          } else if (res.accessLevel !== cloudAccessLevelRef.current) {
            cloudSyncService.setCloudState(true, res.accessLevel === 'admin');
            setCloudAccessLevel(res.accessLevel);
          }
        });
      }
    });

    unsubWorkspaceRef.current = unsubscribeCloud;

    return () => {
      if (unsubWorkspaceRef.current === unsubscribeCloud) {
        unsubWorkspaceRef.current = null;
      }
      unsubscribeCloud();
    };
  }, [cloudStatus, authUser, cloudAccessLevel]);

  // Subscribe to local storage & broadcast events
  useEffect(() => {
    const unsubscribe = storageService.subscribe((updatedOrders, lastEvent) => {
      setOrders(updatedOrders);
      setLastSyncTime(new Date());

      if (lastEvent) {
        setLiveToast({
          message: `${lastEvent.userName}: ${lastEvent.action}`,
          timestamp: Date.now()
        });
      }
    });

    const unsubCloudErrors = cloudSyncService.onSyncError((errorMsg) => {
      setLiveToast({
        message: `⚠️ ${errorMsg}`,
        timestamp: Date.now()
      });
    });

    const unsubSyncState = cloudSyncService.onSyncStateChange((nextState) => {
      setSyncState(nextState);
    });

    return () => {
      unsubscribe();
      unsubCloudErrors();
      unsubSyncState();
    };
  }, []);

  // Auto-retry unsynced local order edits when network returns or tab regains focus
  useEffect(() => {
    if (cloudStatus !== 'connected') return;

    const triggerRetry = () => {
      if (!cloudSyncService.hasFailedOrderWrites()) return;
      const now = Date.now();
      if (now - lastAutoRetryRef.current < 15000) return;
      lastAutoRetryRef.current = now;
      void cloudSyncService.retryFailedOrders(storageService.getOrders()).then((count) => {
        if (count > 0) {
          setLiveToast({
            message: `✅ Se sincronizaron ${count} cambio(s) pendiente(s) con la nube.`,
            timestamp: Date.now()
          });
        }
      });
    };

    window.addEventListener('online', triggerRetry);
    window.addEventListener('focus', triggerRetry);
    return () => {
      window.removeEventListener('online', triggerRetry);
      window.removeEventListener('focus', triggerRetry);
    };
  }, [cloudStatus]);

  const handleManualRetrySync = async () => {
    lastAutoRetryRef.current = Date.now();
    const succeeded = await cloudSyncService.retryFailedOrders(storageService.getOrders());
    if (succeeded > 0) {
      setLiveToast({
        message: `✅ Se sincronizaron ${succeeded} orden(es) con la nube.`,
        timestamp: Date.now()
      });
    } else if (cloudSyncService.hasFailedOrderWrites()) {
      setLiveToast({
        message: '⚠️ Aún hay cambios que no pudieron guardarse en la nube. Revisa permisos o conexión.',
        timestamp: Date.now()
      });
    }
  };

  // Clear live toast after 4.5 seconds
  useEffect(() => {
    if (liveToast) {
      const timer = setTimeout(() => {
        setLiveToast(null);
      }, 4500);
      return () => clearTimeout(timer);
    }
  }, [liveToast]);

  // Periodic automatic priority check (cambio automático continuo según fecha de entrega)
  useEffect(() => {
    if (!currentUser || cloudStatus !== 'connected') return;

    const checkPriorities = () => {
      const actingUser = getEffectiveUser();
      const result = storageService.recalculateAllPriorities(actingUser);
      if (result.updatedCount > 0) {
        setOrders(storageService.getOrders());
        setLiveToast({
          message: `⚡ Cambio Automático: ${result.updatedCount} orden(es) pasaron a nueva prioridad por plazo de entrega (≤ 24h / atrasada a Urgente).`,
          timestamp: Date.now()
        });
      }
    };

    const interval = setInterval(checkPriorities, 30000);
    return () => clearInterval(interval);
  }, [currentUser, cloudStatus]);

  const handleGoogleSignIn = async () => {
    setCloudAuthBusy(true);
    setCloudAuthError(null);
    try {
      await signInWithGoogle();
    } catch (err) {
      const msg = err instanceof Error ? err.message : '';
      if (!msg.includes('popup-closed-by-user') && !msg.includes('cancelled-popup-request')) {
        setCloudAuthError('No se pudo completar el inicio de sesión con Google. Inténtalo de nuevo.');
      }
    } finally {
      setCloudAuthBusy(false);
    }
  };

  const handleGoogleSignOut = async () => {
    setCloudAuthBusy(true);
    try {
      if (unsubWorkspaceRef.current) {
        unsubWorkspaceRef.current();
        unsubWorkspaceRef.current = null;
      }
      cloudSyncService.setCloudState(false, false);
      setCloudStatus('unauthenticated');
      await signOutGoogle();
    } finally {
      setCloudAuthBusy(false);
    }
  };

  const handleSubmitJoinRequest = async (note: string) => {
    if (!authUser) return;
    setCloudAuthBusy(true);
    setCloudAuthError(null);
    try {
      await cloudSyncService.requestWorkspaceAccess(authUser, note);
      setHasPendingJoinRequest(true);
    } catch (err) {
      setCloudAuthError(err instanceof Error ? err.message : 'No se pudo enviar la solicitud.');
    } finally {
      setCloudAuthBusy(false);
    }
  };

  const handleRefreshCloudApproval = async () => {
    if (!authUser) return;
    setCloudAuthBusy(true);
    try {
      const res = await cloudSyncService.checkUserAuthorization(authUser);
      if (res.authorized && res.accessLevel) {
        await activateCloudSession(authUser, res.accessLevel);
      } else {
        const pending = await cloudSyncService.hasPendingJoinRequest(authUser.uid);
        setHasPendingJoinRequest(pending);
      }
    } finally {
      setCloudAuthBusy(false);
    }
  };

  const getEffectiveUser = (): UserAccount => {
    return (
      currentUser ||
      users[0] || {
        id: 'u-anon',
        username: 'operario',
        fullName: 'Operario de Planta',
        role: 'operator'
      }
    );
  };

  useEffect(() => {
    if (currentUser) {
      const perms = getUserPermissions(currentUser);
      if (isSalesRole(currentUser)) {
        if (currentTab !== 'clients') {
          setCurrentTab('clients');
        }
        return;
      }
      if (!perms.canUpdateStages && (currentTab === 'kanban' || currentTab === 'operator')) {
        setCurrentTab('list');
      }
      if (!canAccessPriceList(currentUser) && currentTab === 'prices') {
        setCurrentTab('list');
      }
      if (!canAccessClientOrders(currentUser) && currentTab === 'clients') {
        setCurrentTab('list');
      }
    }
  }, [currentUser, currentTab]);

  const handleLogin = (user: UserAccount) => {
    setCurrentUser(user);
    storageService.setSession(user);
    const perms = getUserPermissions(user);
    if (isSalesRole(user)) {
      setCurrentTab('clients');
      setIsLoginModalOpen(false);
      return;
    }
    if (!perms.canUpdateStages && (currentTab === 'kanban' || currentTab === 'operator')) {
      setCurrentTab('list');
    }
    if (!canAccessPriceList(user) && currentTab === 'prices') {
      setCurrentTab('list');
    }
    if (!canAccessClientOrders(user) && currentTab === 'clients') {
      setCurrentTab('list');
    }
    setIsLoginModalOpen(false);
  };

  const handleLogout = () => {
    storageService.setSession(null);
    setCurrentUser(null);
    setIsLoginModalOpen(true);
  };

  // Stage update handler
  const handleUpdateStage = (
    orderId: string,
    stageId: ProcessStageId,
    updates: {
      status: StageStatus;
      machine?: string;
      notes?: string;
      scrapQuantity?: number;
      producedQuantity?: number;
      sheetsInRun?: number;
      ensureRequired?: boolean;
    }
  ) => {
    const actingUser = getEffectiveUser();
    const updated = storageService.updateStage(orderId, stageId, updates, actingUser);
    if (updated) {
      setOrders(storageService.getOrders());

      // If printing stage completed, notify that it passed to finishing
      if (updates.status === 'completed' && stageId === 'printing') {
        setLiveToast({
          message: `✓ Impresión completada en ${orderId}. Transferida a Estación de Acabados para colocar procesos manualmente.`,
          timestamp: Date.now()
        });
      }

      // If finished last stage, trigger celebration confetti
      if (updates.status === 'completed' && stageId === 'dispatch') {
        try {
          confetti({
            particleCount: 80,
            spread: 70,
            origin: { y: 0.6 }
          });
        } catch (e) {
          // ignore
        }
      }
    }
  };

  // Quick advance stage
  const handleQuickAdvance = (order: ProductionOrder) => {
    const currentStageIndex = order.stages.findIndex((s) => s.id === order.currentStageId);
    if (currentStageIndex === -1) return;

    handleUpdateStage(order.id, order.currentStageId, {
      status: 'completed'
    });
  };

  // Handle sequential check toggle for stages according to process order
  const handleToggleCheckStage = (
    orderId: string,
    stageId: ProcessStageId,
    options?: { ensureRequired?: boolean }
  ) => {
    const actingUser = getEffectiveUser();
    const result = storageService.toggleStageCheck(orderId, stageId, actingUser, options);
    if (result.success) {
      setOrders(storageService.getOrders());
      setLiveToast({
        message: result.message,
        timestamp: Date.now()
      });

      // If the stage completed finishes the order
      if (result.order?.status === 'finalizada') {
        try {
          confetti({
            particleCount: 90,
            spread: 75,
            origin: { y: 0.6 }
          });
        } catch {}
      }
    } else {
      setLiveToast({
        message: `⚠️ ${result.message}`,
        timestamp: Date.now()
      });
    }
  };

  const handleMarkAllFinishing = (orderId: string) => {
    const actingUser = getEffectiveUser();
    const updated = storageService.markAllFinishingCompleted(orderId, actingUser);
    if (updated) {
      setOrders(storageService.getOrders());
      setLiveToast({
        message: `✓ Todos los acabados marcados: ¡Orden ${orderId} finalizada como OC Completada!`,
        timestamp: Date.now()
      });
      try {
        confetti({
          particleCount: 90,
          spread: 75,
          origin: { y: 0.6 }
        });
      } catch {}
    }
  };

  const handleUnmarkAllFinishing = (orderId: string) => {
    const actingUser = getEffectiveUser();
    const updated = storageService.unmarkAllFinishing(orderId, actingUser);
    if (updated) {
      setOrders(storageService.getOrders());
      setLiveToast({
        message: `✕ Se desmarcaron los acabados de ${orderId}`,
        timestamp: Date.now()
      });
    }
  };

  // Save or edit order
  const handleSaveOrder = (order: ProductionOrder) => {
    const actingUser = getEffectiveUser();
    storageService.saveOrder(order, actingUser);
    setOrders(storageService.getOrders());
    setIsOrderModalOpen(false);
    setOrderToEdit(null);
  };

  // Delete order
  const handleDeleteOrder = (orderId: string) => {
    const actingUser = getEffectiveUser();
    storageService.deleteOrder(orderId, actingUser);
    setOrders(storageService.getOrders());
  };

  // Quick inline update for Purchase Order (OC)
  const handleUpdatePurchaseOrder = (orderId: string, purchaseOrder: string) => {
    const actingUser = getEffectiveUser();
    const updated = storageService.updateOrderPurchaseOrder(orderId, purchaseOrder, actingUser);
    if (!updated) return;
    setOrders(storageService.getOrders());
    const cleanOc = purchaseOrder.trim();
    setLiveToast({
      message: cleanOc
        ? `📄 OC ${cleanOc} asignada a la orden ${orderId}`
        : `📄 OC eliminada de la orden ${orderId}`,
      timestamp: Date.now()
    });
  };

  // Import from Excel (solo agrega nuevas OPs y completa OC faltante en existentes sin modificar su avance)
  const handleImportSuccess = (newOrders: ProductionOrder[]) => {
    const actingUser = getEffectiveUser();
    const { addedCount, ocUpdatedCount, skippedCount } = storageService.importOrders(
      newOrders,
      actingUser
    );
    setOrders(storageService.getOrders());
    if (addedCount > 0 || ocUpdatedCount > 0) {
      const parts: string[] = [];
      if (addedCount > 0) parts.push(`${addedCount} nuevas órdenes agregadas`);
      if (ocUpdatedCount > 0) parts.push(`OC completada en ${ocUpdatedCount} órdenes existentes`);
      if (skippedCount > 0) parts.push(`${skippedCount} sin cambios`);
      setLiveToast({
        message: `📥 ${parts.join(' · ')}`,
        timestamp: Date.now()
      });
      try {
        confetti({ particleCount: 50, spread: 60 });
      } catch {}
    } else {
      setLiveToast({
        message: `ℹ️ No hubo órdenes nuevas ni OCs por completar (${skippedCount} ya cargadas se mantuvieron sin cambios)`,
        timestamp: Date.now()
      });
    }
  };

  // Save new user
  const handleSaveUser = (newUser: UserAccount) => {
    const updatedUsers = storageService.saveUser(newUser);
    setUsers(updatedUsers);
  };

  // Update existing user
  const handleUpdateUser = (updatedUser: UserAccount) => {
    const actingUser = getEffectiveUser();
    const updatedUsers = storageService.updateUser(updatedUser, actingUser);
    setUsers(updatedUsers);
    if (currentUser && currentUser.id === updatedUser.id) {
      setCurrentUser(updatedUser);
    }
  };

  // Delete user
  const handleDeleteUser = (userId: string) => {
    const actingUser = getEffectiveUser();
    const result = storageService.deleteUser(userId, actingUser);
    if (result.success) {
      setUsers(result.users);
      if (currentUser && currentUser.id === userId) {
        handleLogout();
      }
    }
    return result;
  };

  // Reset to default demo data
  const handleResetDemo = () => {
    setIsResetDemoConfirmOpen(true);
  };

  const handleConfirmResetDemo = () => {
    const reset = storageService.resetToDefaults();
    setOrders(reset);
    setIsResetDemoConfirmOpen(false);
  };

  // Clear all data with password
  const handleConfirmClearAll = (password: string) => {
    const actingUser = getEffectiveUser();
    const result = storageService.clearAllOrders(password, actingUser);
    if (result.success) {
      setOrders([]);
    }
    return result;
  };

  // Update print timer for printing stage
  const handleUpdateTimer = (orderId: string, timerData: any) => {
    const actingUser = getEffectiveUser();
    const updated = storageService.updatePrintTimer(orderId, timerData, actingUser);
    if (updated) {
      setOrders(storageService.getOrders());
      if (timerData?.status === 'completed') {
        setLiveToast({
          message: `✓ Impresión completada en ${orderId}. Transferida a Estación de Acabados para colocar procesos manualmente.`,
          timestamp: Date.now()
        });
      }
    }
  };

  // Update order priority (interactive badge)
  const handleUpdatePriority = (orderId: string, priority: OrderPriority, mode: 'auto' | 'manual') => {
    const actingUser = getEffectiveUser();
    const updated = storageService.updateOrderPriority(orderId, priority, mode, actingUser);
    if (updated) {
      setOrders(storageService.getOrders());
      setLiveToast({
        message: `${orderId}: Prioridad ${mode === 'auto' ? 'calculada automáticamente' : 'fijada manual'} a [${priority.toUpperCase()}]`,
        timestamp: Date.now()
      });
    }
  };

  const handleUpdateSheetsInRun = (orderId: string, sheets: number) => {
    const actingUser = getEffectiveUser();
    storageService.updateSheetsInRun(orderId, sheets, actingUser);
    setOrders(storageService.getOrders());
  };

  // Recalculate all priorities automatically based on delivery dates
  const handleRecalculateAllPriorities = () => {
    const actingUser = getEffectiveUser();
    const result = storageService.recalculateAllPriorities(actingUser);
    setOrders(storageService.getOrders());

    if (result.updatedCount > 0) {
      setLiveToast({
        message: `⚡ Modificación Automática: Se actualizaron ${result.updatedCount} órdenes según su fecha de entrega.`,
        timestamp: Date.now()
      });
      try {
        confetti({
          particleCount: 45,
          spread: 60,
          origin: { y: 0.6 }
        });
      } catch {}
    } else {
      setLiveToast({
        message: `⚡ Modificación Automática: Todas las ${result.totalChecked} órdenes ya están sincronizadas con sus fechas de entrega.`,
        timestamp: Date.now()
      });
    }
  };

  // Handle Price List Excel Import
  const handleImportPrices = (items: ParsedPriceItem[]) => {
    const actingUser = getEffectiveUser();
    const result = storageService.importPriceList(items, actingUser);
    setOrders(storageService.getOrders());
    const parts: string[] = [];
    if (result.createdCount > 0) parts.push(`${result.createdCount} nuevas órdenes`);
    if (result.updatedCount > 0) parts.push(`${result.updatedCount} totales completados`);
    if (result.skippedCount > 0) parts.push(`${result.skippedCount} existentes conservadas sin cambios`);
    setLiveToast({
      message: `💰 Total: ${parts.join(' · ') || 'Sin cambios pendientes.'}`,
      timestamp: Date.now()
    });
    if (result.createdCount > 0 || result.updatedCount > 0) {
      try {
        confetti({
          particleCount: 50,
          spread: 70,
          origin: { y: 0.6 }
        });
      } catch {}
    }
  };

  // Handle single order price update
  const handleUpdatePrice = (
    orderId: string,
    totalPrice: number,
    unitPrice?: number,
    currency?: string
  ) => {
    const actingUser = getEffectiveUser();
    const updated = storageService.updateSingleOrderPrice(orderId, totalPrice, unitPrice, currency, actingUser);
    if (updated) {
      setOrders(storageService.getOrders());
      setLiveToast({
        message: `${orderId}: Precio actualizado a ${currency || 'S/'} ${totalPrice.toFixed(2)}`,
        timestamp: Date.now()
      });
    }
  };

  // Handle single order status update
  const handleUpdateStatus = (orderId: string, status: OrderOverallStatus) => {
    const actingUser = getEffectiveUser();
    const updated = storageService.updateOrderStatus(orderId, status, actingUser);
    if (updated) {
      setOrders(storageService.getOrders());
      setLiveToast({
        message:
          status === 'entregada'
            ? `📦 ${orderId}: Marcada como ENTREGADA y eliminada de Lista de Órdenes y Total`
            : `${orderId}: Estado general actualizado a [${status.toUpperCase()}]`,
        timestamp: Date.now()
      });
    }
  };

  // Mark OP as delivered and remove from active lists
  const handleMarkDelivered = (orderId: string) => {
    const actingUser = getEffectiveUser();
    const updated = storageService.markOrderDelivered(orderId, actingUser);
    if (updated) {
      setOrders(storageService.getOrders());
      setLiveToast({
        message: `📦 ${orderId}: Marcada como ENTREGADA y eliminada de Lista de Órdenes y Total`,
        timestamp: Date.now()
      });
    }
  };

  // Toggle "Listo para Auditoría" status in Acabados
  const handleToggleReadyForAudit = (orderId: string) => {
    const actingUser = getEffectiveUser();
    const updated = storageService.toggleOrderReadyForAudit(orderId, actingUser);
    if (updated) {
      setOrders(storageService.getOrders());
      setLiveToast({
        message: updated.readyForAudit
          ? `📋 ${orderId}: Marcada como LISTO PARA AUDITORÍA`
          : `📋 ${orderId}: Se retiró el estado Listo para Auditoría`,
        timestamp: Date.now()
      });
    }
  };

  // Toggle "Listo por Entregar" status in Acabados
  const handleToggleReadyForDelivery = (orderId: string) => {
    const actingUser = getEffectiveUser();
    const updated = storageService.toggleOrderReadyForDelivery(orderId, actingUser);
    if (updated) {
      setOrders(storageService.getOrders());
      setLiveToast({
        message: updated.readyForDelivery
          ? `🚚 ${orderId}: Marcada como LISTO POR ENTREGAR`
          : `🚚 ${orderId}: Se retiró el estado Listo por Entregar`,
        timestamp: Date.now()
      });
    }
  };

  // Toggle "En Revisión" status in Acabados
  const handleToggleInRevision = (orderId: string) => {
    const actingUser = getEffectiveUser();
    const updated = storageService.toggleOrderInRevision(orderId, actingUser);
    if (updated) {
      setOrders(storageService.getOrders());
      setLiveToast({
        message: updated.inRevision
          ? `🔍 ${orderId}: Marcada como EN REVISIÓN`
          : `🔍 ${orderId}: Se retiró el estado En Revisión`,
        timestamp: Date.now()
      });
    }
  };

  // Toggle "En Troquelado" status in Acabados
  const handleToggleInDieCut = (orderId: string) => {
    const actingUser = getEffectiveUser();
    const updated = storageService.toggleOrderInDieCut(orderId, actingUser);
    if (updated) {
      setOrders(storageService.getOrders());
      setLiveToast({
        message: updated.inDieCut
          ? `✂️ ${orderId}: Marcada como EN TROQUELADO`
          : `✂️ ${orderId}: Se retiró el estado En Troquelado`,
        timestamp: Date.now()
      });
    }
  };

  // Toggle "En Enhebrado" status in Acabados
  const handleToggleInThreading = (orderId: string) => {
    const actingUser = getEffectiveUser();
    const updated = storageService.toggleOrderInThreading(orderId, actingUser);
    if (updated) {
      setOrders(storageService.getOrders());
      setLiveToast({
        message: updated.inThreading
          ? `🧵 ${orderId}: Marcada como EN ENHEBRADO`
          : `🧵 ${orderId}: Se retiró el estado En Enhebrado`,
        timestamp: Date.now()
      });
    }
  };

  // Toggle "En Contraplacado" status in Acabados
  const handleToggleInMounting = (orderId: string) => {
    const actingUser = getEffectiveUser();
    const updated = storageService.toggleOrderInMounting(orderId, actingUser);
    if (updated) {
      setOrders(storageService.getOrders());
      setLiveToast({
        message: updated.inMounting
          ? `📚 ${orderId}: Marcada como EN CONTRAPLACADO`
          : `📚 ${orderId}: Se retiró el estado En Contraplacado`,
        timestamp: Date.now()
      });
    }
  };

  // Toggle "En UV Sectorizado" status in Acabados
  const handleToggleInSpotUv = (orderId: string) => {
    const actingUser = getEffectiveUser();
    const updated = storageService.toggleOrderInSpotUv(orderId, actingUser);
    if (updated) {
      setOrders(storageService.getOrders());
      setLiveToast({
        message: updated.inSpotUv
          ? `☀️ ${orderId}: Marcada como EN UV SECTORIZADO`
          : `☀️ ${orderId}: Se retiró el estado En UV Sectorizado`,
        timestamp: Date.now()
      });
    }
  };

  // Toggle "En Plastificado" status in Acabados
  const handleToggleInLaminating = (orderId: string) => {
    const actingUser = getEffectiveUser();
    const updated = storageService.toggleOrderInLaminating(orderId, actingUser);
    if (updated) {
      setOrders(storageService.getOrders());
      setLiveToast({
        message: updated.inLaminating
          ? `🛡️ ${orderId}: Marcada como EN PLASTIFICADO`
          : `🛡️ ${orderId}: Se retiró el estado En Plastificado`,
        timestamp: Date.now()
      });
    }
  };

  // Toggle "En Foils" status in Acabados
  const handleToggleInFoils = (orderId: string) => {
    const actingUser = getEffectiveUser();
    const updated = storageService.toggleOrderInFoils(orderId, actingUser);
    if (updated) {
      setOrders(storageService.getOrders());
      setLiveToast({
        message: updated.inFoils
          ? `✨ ${orderId}: Marcada como EN FOILS`
          : `✨ ${orderId}: Se retiró el estado En Foils`,
        timestamp: Date.now()
      });
    }
  };

  // Toggle "En Perforación" status in Acabados
  const handleToggleInPerforation = (orderId: string) => {
    const actingUser = getEffectiveUser();
    const updated = storageService.toggleOrderInPerforation(orderId, actingUser);
    if (updated) {
      setOrders(storageService.getOrders());
      setLiveToast({
        message: updated.inPerforation
          ? `🔘 ${orderId}: Marcada como EN PERFORACIÓN`
          : `🔘 ${orderId}: Se retiró el estado En Perforación`,
        timestamp: Date.now()
      });
    }
  };

  // Toggle "En Corte" status in Acabados
  const handleToggleInCutting = (orderId: string) => {
    const actingUser = getEffectiveUser();
    const updated = storageService.toggleOrderInCutting(orderId, actingUser);
    if (updated) {
      setOrders(storageService.getOrders());
      setLiveToast({
        message: updated.inCutting
          ? `🔪 ${orderId}: Marcada como EN CORTE`
          : `🔪 ${orderId}: Se retiró el estado En Corte`,
        timestamp: Date.now()
      });
    }
  };

  if (cloudStatus !== 'connected') {
    return (
      <CloudConnectScreen
        status={cloudStatus}
        authUser={authUser}
        hasPendingRequest={hasPendingJoinRequest}
        isBusy={cloudAuthBusy}
        errorMessage={cloudAuthError}
        onSignInGoogle={() => void handleGoogleSignIn()}
        onSignOutGoogle={() => void handleGoogleSignOut()}
        onSubmitJoinRequest={handleSubmitJoinRequest}
        onRefreshStatus={handleRefreshCloudApproval}
      />
    );
  }

  return (
    <div className="min-h-screen bg-[#0c0e14] text-slate-100 flex flex-col font-sans overflow-x-hidden">
      {/* Top Navbar */}
      <Navbar
        currentUser={currentUser}
        currentTab={currentTab}
        onSelectTab={setCurrentTab}
        onOpenImportModal={() => setIsImportModalOpen(true)}
        onOpenNewOrderModal={() => {
          setOrderToEdit(null);
          setIsOrderModalOpen(true);
        }}
        onOpenUserModal={() => {
          setUserModalInitialTab('users');
          setIsUserModalOpen(true);
        }}
        onOpenCloudTeamModal={() => {
          setUserModalInitialTab('cloud');
          setIsUserModalOpen(true);
        }}
        onOpenLoginModal={() => setIsLoginModalOpen(true)}
        onLogout={handleLogout}
        lastSyncTime={lastSyncTime}
        cloudEmail={authUser?.email}
        cloudIsAdmin={cloudAccessLevel === 'admin'}
        pendingJoinRequestsCount={joinRequests.length}
        onSignOutGoogle={() => void handleGoogleSignOut()}
      />

      {/* Persistent warning bar when local edits failed to reach Firestore */}
      {syncState.failedCount > 0 && (
        <div className="bg-amber-950/80 border-b border-amber-500/40 px-3 sm:px-6 py-2">
          <div className="max-w-[1920px] mx-auto flex flex-wrap items-center justify-between gap-2 text-xs text-amber-100">
            <div className="flex items-start sm:items-center gap-2 min-w-0">
              <AlertTriangle className="w-4 h-4 text-amber-400 shrink-0 mt-0.5 sm:mt-0" />
              <div className="min-w-0">
                <span className="font-semibold">
                  {syncState.failedCount} orden(es) con cambios aún no visibles para otros usuarios.
                </span>
                {syncState.lastError && (
                  <span className="ml-2 text-amber-200/80 break-words">{syncState.lastError}</span>
                )}
              </div>
            </div>
            <button
              onClick={() => void handleManualRetrySync()}
              disabled={syncState.isRetrying}
              className="inline-flex items-center gap-1.5 px-3 py-1 rounded-lg bg-amber-500 hover:bg-amber-400 disabled:opacity-60 text-slate-950 font-semibold transition-colors shrink-0"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${syncState.isRetrying ? 'animate-spin' : ''}`} />
              {syncState.isRetrying ? 'Reintentando...' : 'Reintentar ahora'}
            </button>
          </div>
        </div>
      )}

      {/* Real-time event ticker notification */}
      {liveToast && (
        <div className="fixed bottom-3 left-3 right-3 sm:left-auto sm:bottom-4 sm:right-4 z-50 sm:max-w-md bg-slate-900 border border-cyan-500/80 shadow-2xl rounded-xl p-3 flex items-center space-x-3 animate-in slide-in-from-bottom-3 duration-200">
          <div className="w-2.5 h-2.5 rounded-full bg-cyan-400 animate-ping shrink-0" />
          <div className="text-xs text-slate-200 font-medium line-clamp-2">
            {liveToast.message}
          </div>
          <button
            onClick={() => setLiveToast(null)}
            className="text-slate-500 hover:text-slate-300 ml-auto shrink-0 text-xs px-1"
          >
            ✕
          </button>
        </div>
      )}

      {/* Main Content Area */}
      <main className="flex-1 max-w-[1920px] w-full mx-auto px-2.5 sm:px-5 lg:px-6 py-3 sm:py-5">
        {!currentUser ? (
          <div className="min-h-[60vh] flex flex-col items-center justify-center text-center px-4">
            <div className="max-w-md w-full bg-slate-900/70 border border-slate-800 rounded-2xl p-8 shadow-xl">
              <h1 className="text-xl font-bold text-white mb-2">Acceso Restringido</h1>
              <p className="text-sm text-slate-400 mb-6">
                Debes iniciar sesión con tu usuario autorizado para visualizar las órdenes y tableros de producción.
              </p>
              <button
                onClick={() => setIsLoginModalOpen(true)}
                className="px-5 py-2.5 bg-cyan-600 hover:bg-cyan-500 text-white rounded-xl text-sm font-semibold transition-colors shadow-md shadow-cyan-900/30"
              >
                Iniciar Sesión
              </button>
            </div>
          </div>
        ) : (
          <>
            {currentTab === 'list' && canAccessOrderList(currentUser) && (
              <OrderListView
                orders={orders}
                currentUser={currentUser}
                onOpenStageModal={(order, stageId) => {
                  setSelectedOrderForStage(order);
                  setSelectedStageId(stageId);
                  setIsStageModalOpen(true);
                }}
                onOpenTravelerModal={(order) => {
                  setSelectedOrderForTraveler(order);
                  setIsTravelerModalOpen(true);
                }}
                onOpenEditModal={(order) => {
                  setOrderToEdit(order);
                  setIsOrderModalOpen(true);
                }}
                onDeleteOrder={handleDeleteOrder}
                onQuickAdvance={handleQuickAdvance}
                onOpenClearDataModal={() => setIsClearDataModalOpen(true)}
                onUpdateTimer={handleUpdateTimer}
                onUpdatePriority={handleUpdatePriority}
                onRecalculateAllPriorities={handleRecalculateAllPriorities}
                onToggleCheckStage={handleToggleCheckStage}
                onMarkDelivered={handleMarkDelivered}
                onUpdatePurchaseOrder={handleUpdatePurchaseOrder}
              />
            )}

            {currentTab === 'clients' && canAccessClientOrders(currentUser) && (
              <ClientOrdersView
                orders={orders}
                currentUser={currentUser}
                onOpenTravelerModal={(order) => {
                  setSelectedOrderForTraveler(order);
                  setIsTravelerModalOpen(true);
                }}
              />
            )}

            {currentTab === 'kanban' && getUserPermissions(currentUser).canUpdateStages && (
              <KanbanView
                orders={orders}
                currentUser={currentUser}
                onOpenStageModal={(order, stageId) => {
                  setSelectedOrderForStage(order);
                  setSelectedStageId(stageId);
                  setIsStageModalOpen(true);
                }}
                onOpenTravelerModal={(order) => {
                  setSelectedOrderForTraveler(order);
                  setIsTravelerModalOpen(true);
                }}
                onQuickAdvance={handleQuickAdvance}
                onUpdateTimer={handleUpdateTimer}
                onUpdateStage={handleUpdateStage}
                onUpdatePriority={handleUpdatePriority}
                onUpdateSheetsInRun={handleUpdateSheetsInRun}
              />
            )}

            {currentTab === 'operator' && getUserPermissions(currentUser).canUpdateStages && (
              <OperatorStationView
                orders={orders}
                currentUser={currentUser}
                onOpenStageModal={(order, stageId) => {
                  setSelectedOrderForStage(order);
                  setSelectedStageId(stageId);
                  setIsStageModalOpen(true);
                }}
                onOpenTravelerModal={(order) => {
                  setSelectedOrderForTraveler(order);
                  setIsTravelerModalOpen(true);
                }}
                onQuickAdvance={handleQuickAdvance}
                onUpdateStage={handleUpdateStage}
                onToggleCheckStage={handleToggleCheckStage}
                onMarkAllFinishing={handleMarkAllFinishing}
                onUnmarkAllFinishing={handleUnmarkAllFinishing}
                onUpdateTimer={handleUpdateTimer}
                onUpdatePriority={handleUpdatePriority}
                onUpdateSheetsInRun={handleUpdateSheetsInRun}
                onMarkDelivered={handleMarkDelivered}
                onToggleReadyForAudit={handleToggleReadyForAudit}
                onToggleReadyForDelivery={handleToggleReadyForDelivery}
                onToggleInRevision={handleToggleInRevision}
                onToggleInDieCut={handleToggleInDieCut}
                onToggleInThreading={handleToggleInThreading}
                onToggleInMounting={handleToggleInMounting}
                onToggleInSpotUv={handleToggleInSpotUv}
                onToggleInLaminating={handleToggleInLaminating}
                onToggleInFoils={handleToggleInFoils}
                onToggleInPerforation={handleToggleInPerforation}
                onToggleInCutting={handleToggleInCutting}
              />
            )}

            {currentTab === 'prices' && canAccessPriceList(currentUser) && (
              <PriceListView
                orders={orders}
                currentUser={currentUser}
                onImportPrices={handleImportPrices}
                onUpdatePrice={handleUpdatePrice}
                onUpdateStatus={handleUpdateStatus}
                onOpenOrderModal={(order) => {
                  setOrderToEdit(order);
                  setIsOrderModalOpen(true);
                }}
              />
            )}
          </>
        )}
      </main>

      {/* Footer (hidden on print) */}
      <footer className="no-print mt-auto border-t border-slate-900 bg-slate-950 py-4 text-xs text-slate-500">
        <div className="max-w-[1920px] mx-auto px-3 sm:px-5 lg:px-6 flex flex-col sm:flex-row items-center justify-between gap-2">
          <div className="flex items-center space-x-2">
            <span className="font-semibold text-slate-400">RF IMPRESIONES v2.4</span>
            <span>·</span>
            <span>Sistema de Taller y Producción Gráfica</span>
            <span>·</span>
            <span className="text-emerald-400 font-mono text-[11px]">Guardado en Nube Compartida</span>
          </div>

          {currentUser && !isSalesRole(currentUser) && (
            <div className="flex items-center space-x-3">
              <button
                onClick={() => setIsImportModalOpen(true)}
                className="text-slate-400 hover:text-emerald-400 transition-colors flex items-center space-x-1"
              >
                <FileSpreadsheet className="w-3.5 h-3.5" />
                <span>Plantilla Excel</span>
              </button>
              <span>·</span>
              <button
                onClick={() => setIsClearDataModalOpen(true)}
                className="text-slate-400 hover:text-rose-400 transition-colors flex items-center space-x-1"
                title="Eliminar todos los datos cargados mediante contraseña"
              >
                <span>Vaciar Datos (Clave)</span>
              </button>
              <span>·</span>
              <button
                onClick={handleResetDemo}
                className="text-slate-400 hover:text-slate-200 transition-colors flex items-center space-x-1"
                title="Restaurar órdenes de ejemplo"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span>Restaurar Datos Ejemplo</span>
              </button>
            </div>
          )}
        </div>
      </footer>

      {/* All Application Modals */}
      <LoginModal
        isOpen={!currentUser || isLoginModalOpen}
        onClose={() => {
          if (currentUser) {
            setIsLoginModalOpen(false);
          }
        }}
        onLogin={handleLogin}
        users={users}
        currentUser={currentUser}
        mandatory={!currentUser}
      />

      <ExcelImportModal
        isOpen={isImportModalOpen}
        onClose={() => setIsImportModalOpen(false)}
        onImportSuccess={handleImportSuccess}
        currentUser={currentUser || users[0]}
        existingOrderIds={orders.map((o) => o.id)}
        existingOrders={orders.map((o) => ({
          id: o.id,
          purchaseOrder: o.purchaseOrder,
          itemCode: o.itemCode,
          jobName: o.jobName || o.productType,
          client: o.client,
          quantity: o.quantity,
          deliveryDate: o.deliveryDate,
          status: o.status,
          isModified: isOrderModified(o)
        }))}
      />

      <OrderModal
        isOpen={isOrderModalOpen}
        onClose={() => {
          setIsOrderModalOpen(false);
          setOrderToEdit(null);
        }}
        orderToEdit={orderToEdit}
        onSave={handleSaveOrder}
        currentUser={currentUser || users[0]}
      />

      <StageUpdateModal
        isOpen={isStageModalOpen}
        onClose={() => {
          setIsStageModalOpen(false);
          setSelectedOrderForStage(null);
        }}
        order={selectedOrderForStage}
        initialStageId={selectedStageId}
        currentUser={currentUser || users[0]}
        onUpdateStage={handleUpdateStage}
        onUpdateTimer={handleUpdateTimer}
      />

      <OrderTravelerModal
        isOpen={isTravelerModalOpen}
        onClose={() => {
          setIsTravelerModalOpen(false);
          setSelectedOrderForTraveler(null);
        }}
        order={selectedOrderForTraveler}
      />

      <UserManagementModal
        isOpen={isUserModalOpen}
        onClose={() => setIsUserModalOpen(false)}
        users={users}
        currentUser={currentUser}
        onSaveUser={handleSaveUser}
        onUpdateUser={handleUpdateUser}
        onDeleteUser={handleDeleteUser}
        onRefreshUsers={() => setUsers(storageService.getUsers())}
        cloudIsAdmin={cloudAccessLevel === 'admin'}
        teamMembers={teamMembers}
        joinRequests={joinRequests}
        onApproveJoinRequest={(req, level) => cloudSyncService.approveJoinRequest(req, level)}
        onRejectJoinRequest={(uid) => cloudSyncService.rejectJoinRequest(uid)}
        onUpdateTeamMember={(member, updates) => cloudSyncService.updateTeamMember(member, updates)}
        onRemoveTeamMember={(uid) => cloudSyncService.removeTeamMember(uid)}
        onSyncLocalMissingToCloud={() =>
          cloudSyncService.syncLocalMissingOrdersToCloud(
            storageService.getOrders(),
            storageService.getMachines(),
            storageService.getUsers()
          )
        }
        initialTab={userModalInitialTab}
      />

      <ClearDataModal
        isOpen={isClearDataModalOpen}
        onClose={() => setIsClearDataModalOpen(false)}
        onConfirmClear={handleConfirmClearAll}
        ordersCount={orders.length}
        currentUser={currentUser}
      />

      <ConfirmModal
        isOpen={isResetDemoConfirmOpen}
        title="Restablecer datos de muestra"
        message="¿Restablecer las órdenes del taller con los datos de ejemplo? Esto reemplazará la lista actual en todos los equipos vinculados."
        confirmLabel="Restablecer Muestra"
        variant="warning"
        onConfirm={handleConfirmResetDemo}
        onCancel={() => setIsResetDemoConfirmOpen(false)}
      />
    </div>
  );
}
