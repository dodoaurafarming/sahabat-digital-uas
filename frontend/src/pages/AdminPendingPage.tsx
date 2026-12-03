import { useEffect, useRef, useState, type FormEvent } from 'react';
import { ApiError, adminApi, resolveMediaUrl } from '../services/api';
import type {
  AdminDashboardStats,
  PendingTeacher,
  User,
} from '../types/models';

const ADMIN_POLL_INTERVAL_MS = 5000;

type AdminTab = 'pending' | 'users';
type RoleFilter = 'all' | 'siswa' | 'guru';
type PresenceFilter = 'all' | 'online' | 'logged_in';

interface ResetSuccessState {
  user: User;
  newPassword: string;
}

function generateFriendlyPassword(): string {
  const randomDigits = Math.floor(1000 + Math.random() * 9000);
  return `SDN03-${randomDigits}`;
}

function parseMysqlTimestamp(value?: string | null): Date | null {
  if (!value) return null;
  const normalized = value.includes('T') ? value : value.replace(' ', 'T');
  const parsed = new Date(normalized);
  return Number.isNaN(parsed.getTime()) ? null : parsed;
}

function formatLastSeen(value?: string | null): string {
  const date = parseMysqlTimestamp(value);
  if (!date) return 'Belum pernah login';

  return date.toLocaleString('id-ID', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

function formatDate(dateString: string): string {
  const date = parseMysqlTimestamp(dateString);
  if (!date) return '-';

  return date.toLocaleDateString('id-ID', {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  });
}

function getInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return 'U';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[1][0]}`.toUpperCase();
}

export function AdminPendingPage() {
  const [activeTab, setActiveTab] = useState<AdminTab>('pending');

  // State tab Persetujuan Guru & statistik dasbor
  const [teachers, setTeachers] = useState<PendingTeacher[]>([]);
  const [stats, setStats] = useState<AdminDashboardStats | null>(null);
  const [isLoadingPending, setIsLoadingPending] = useState<boolean>(true);
  const [actionId, setActionId] = useState<number | null>(null);
  const [message, setMessage] = useState<string>('');

  // State tab Pantau Pengguna & Reset Password
  const [users, setUsers] = useState<User[]>([]);
  const [isLoadingUsers, setIsLoadingUsers] = useState<boolean>(true);
  const [roleFilter, setRoleFilter] = useState<RoleFilter>('all');
  const [presenceFilter, setPresenceFilter] = useState<PresenceFilter>('all');
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [usersError, setUsersError] = useState<string>('');
  const [lastSyncedAt, setLastSyncedAt] = useState<Date | null>(null);

  // State modal Reset Password
  const [resetTarget, setResetTarget] = useState<User | null>(null);
  const [newPassword, setNewPassword] = useState<string>('');
  const [showNewPassword, setShowNewPassword] = useState<boolean>(false);
  const [isResetting, setIsResetting] = useState<boolean>(false);
  const [resetError, setResetError] = useState<string>('');
  const [resetSuccess, setResetSuccess] = useState<ResetSuccessState | null>(
    null,
  );
  const [copiedCredentials, setCopiedCredentials] = useState<boolean>(false);

  const isPendingPollingRef = useRef<boolean>(false);
  const isUsersPollingRef = useRef<boolean>(false);

  const loadPendingData = async (signal?: AbortSignal) => {
    const [pendingRes, dashRes] = await Promise.all([
      adminApi.getPendingTeachers(signal),
      adminApi.getDashboard(signal).catch(() => null),
    ]);

    return {
      teachers: pendingRes.teachers ?? [],
      dashboard:
        dashRes && dashRes.role === 'admin'
          ? (dashRes.dashboard as AdminDashboardStats)
          : null,
    };
  };

  const loadUsersData = async (
    filters: {
      role: RoleFilter;
      presence: PresenceFilter;
      search: string;
    },
    signal?: AbortSignal,
  ) => {
    const [usersRes, dashRes] = await Promise.all([
      adminApi.getUsers(
        {
          role: filters.role === 'all' ? undefined : filters.role,
          online_only: filters.presence === 'online' ? true : undefined,
          has_logged_in: filters.presence === 'logged_in' ? true : undefined,
          search: filters.search.trim() !== '' ? filters.search.trim() : undefined,
        },
        signal,
      ),
      adminApi.getDashboard(signal).catch(() => null),
    ]);

    return {
      users: usersRes.users ?? [],
      dashboard:
        dashRes && dashRes.role === 'admin'
          ? (dashRes.dashboard as AdminDashboardStats)
          : null,
    };
  };

  const handleManualRefresh = async () => {
    setMessage('');
    setUsersError('');

    if (activeTab === 'pending') {
      try {
        setIsLoadingPending(true);
        const data = await loadPendingData();
        setTeachers(data.teachers);
        if (data.dashboard) setStats(data.dashboard);
        setLastSyncedAt(new Date());
      } catch {
        setMessage(
          '✗ Gagal memuat daftar persetujuan guru. Pastikan server API aktif.',
        );
      } finally {
        setIsLoadingPending(false);
      }
      return;
    }

    try {
      setIsLoadingUsers(true);
      const data = await loadUsersData({
        role: roleFilter,
        presence: presenceFilter,
        search: searchQuery,
      });
      setUsers(data.users);
      if (data.dashboard) setStats(data.dashboard);
      setLastSyncedAt(new Date());
    } catch {
      setUsersError(
        '✗ Gagal memuat daftar pengguna. Pastikan server API aktif.',
      );
    } finally {
      setIsLoadingUsers(false);
    }
  };

  // HTTP Polling untuk tab Persetujuan Guru & ringkasan dasbor
  useEffect(() => {
    let isCancelled = false;
    const controller = new AbortController();
    isPendingPollingRef.current = false;

    const runSync = async (isInitial: boolean) => {
      if (isCancelled || isPendingPollingRef.current) return;
      isPendingPollingRef.current = true;

      try {
        const data = await loadPendingData(controller.signal);
        if (isCancelled) return;
        setTeachers(data.teachers);
        if (data.dashboard) {
          setStats(data.dashboard);
        }
        setLastSyncedAt(new Date());
      } catch {
        if (!isCancelled && isInitial) {
          setMessage(
            '✗ Gagal memuat daftar persetujuan guru. Pastikan server API aktif.',
          );
        }
      } finally {
        isPendingPollingRef.current = false;
        if (!isCancelled && isInitial) {
          setIsLoadingPending(false);
        }
      }
    };

    runSync(true);
    const intervalId = window.setInterval(() => {
      runSync(false);
    }, ADMIN_POLL_INTERVAL_MS);

    return () => {
      isCancelled = true;
      window.clearInterval(intervalId);
      controller.abort();
      isPendingPollingRef.current = false;
    };
  }, []);

  // HTTP Polling berkala untuk tab Pantau Pengguna & Reset Password
  useEffect(() => {
    if (activeTab !== 'users') return;

    let isCancelled = false;
    const controller = new AbortController();
    isUsersPollingRef.current = false;

    const currentFilters = {
      role: roleFilter,
      presence: presenceFilter,
      search: searchQuery,
    };

    const runUsersSync = async (isInitial: boolean) => {
      if (isCancelled || isUsersPollingRef.current) return;
      isUsersPollingRef.current = true;

      if (isInitial) {
        setIsLoadingUsers(true);
      }

      try {
        const data = await loadUsersData(currentFilters, controller.signal);
        if (isCancelled) return;
        setUsers(data.users);
        setUsersError('');
        if (data.dashboard) {
          setStats(data.dashboard);
        }
        setLastSyncedAt(new Date());
      } catch (error: unknown) {
        if (!isCancelled && isInitial) {
          if (error instanceof DOMException && error.name === 'AbortError') {
            return;
          }
          setUsersError(
            '✗ Gagal memuat daftar siswa dan guru. Pastikan server API aktif.',
          );
        }
      } finally {
        isUsersPollingRef.current = false;
        if (!isCancelled && isInitial) {
          setIsLoadingUsers(false);
        }
      }
    };

    runUsersSync(true);
    const intervalId = window.setInterval(() => {
      runUsersSync(false);
    }, ADMIN_POLL_INTERVAL_MS);

    return () => {
      isCancelled = true;
      window.clearInterval(intervalId);
      controller.abort();
      isUsersPollingRef.current = false;
    };
  }, [activeTab, roleFilter, presenceFilter, searchQuery]);

  const handleApprove = async (teacher: PendingTeacher) => {
    if (!window.confirm(`Setujui akun guru "${teacher.name}"?`)) return;
    setActionId(teacher.id);
    setMessage('');

    try {
      await adminApi.approveTeacher(teacher.id);
      setTeachers((prev) => prev.filter((t) => t.id !== teacher.id));
      setMessage(`✓ ${teacher.name} berhasil disetujui.`);
      const dashRes = await adminApi.getDashboard().catch(() => null);
      if (dashRes && dashRes.role === 'admin') {
        setStats(dashRes.dashboard as AdminDashboardStats);
      }
    } catch (error: unknown) {
      setMessage(
        error instanceof ApiError
          ? `✗ ${error.message}`
          : '✗ Gagal menyetujui guru.',
      );
    } finally {
      setActionId(null);
    }
  };

  const handleReject = async (teacher: PendingTeacher) => {
    const reason = window.prompt(
      `Alasan menolak "${teacher.name}" (opsional):`,
      'Verifikasi identitas tidak berhasil.',
    );
    if (reason === null) return;
    setActionId(teacher.id);
    setMessage('');

    try {
      await adminApi.rejectTeacher(teacher.id, reason);
      setTeachers((prev) => prev.filter((t) => t.id !== teacher.id));
      setMessage(`✗ ${teacher.name} ditolak.`);
      const dashRes = await adminApi.getDashboard().catch(() => null);
      if (dashRes && dashRes.role === 'admin') {
        setStats(dashRes.dashboard as AdminDashboardStats);
      }
    } catch (error: unknown) {
      setMessage(
        error instanceof ApiError
          ? `✗ ${error.message}`
          : '✗ Gagal menolak guru.',
      );
    } finally {
      setActionId(null);
    }
  };

  const openResetModal = (user: User) => {
    setResetTarget(user);
    setNewPassword('');
    setShowNewPassword(false);
    setResetError('');
    setResetSuccess(null);
    setCopiedCredentials(false);
  };

  const closeResetModal = () => {
    if (isResetting) return;
    setResetTarget(null);
    setNewPassword('');
    setShowNewPassword(false);
    setResetError('');
    setResetSuccess(null);
    setCopiedCredentials(false);
  };

  const handleGenerateRandomPassword = () => {
    setNewPassword(generateFriendlyPassword());
    setShowNewPassword(true);
    setResetError('');
  };

  const handleSubmitResetPassword = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (!resetTarget) return;

    const candidatePassword = newPassword.trim();
    if (candidatePassword.length < 6) {
      setResetError('Password baru minimal harus 6 karakter.');
      return;
    }

    setIsResetting(true);
    setResetError('');

    try {
      const response = await adminApi.resetPassword(
        resetTarget.id,
        candidatePassword,
      );
      setResetSuccess({
        user: response.user,
        newPassword: candidatePassword,
      });
      setMessage(
        `✓ Kata sandi untuk ${response.user.name} (${response.user.email}) berhasil diatur ulang.`,
      );
    } catch (error: unknown) {
      setResetError(
        error instanceof ApiError
          ? error.message
          : 'Gagal mengatur ulang kata sandi. Silakan coba lagi.',
      );
    } finally {
      setIsResetting(false);
    }
  };

  const handleCopyCredentials = async () => {
    if (!resetSuccess) return;
    const text = [
      'Kredensial Login Sahabat Digital',
      `Nama: ${resetSuccess.user.name}`,
      `Email: ${resetSuccess.user.email}`,
      `Password Baru: ${resetSuccess.newPassword}`,
    ].join('\n');

    try {
      if (navigator.clipboard && navigator.clipboard.writeText) {
        await navigator.clipboard.writeText(text);
      } else {
        const tempInput = document.createElement('textarea');
        tempInput.value = text;
        tempInput.style.position = 'fixed';
        tempInput.style.opacity = '0';
        document.body.appendChild(tempInput);
        tempInput.select();
        document.execCommand('copy');
        document.body.removeChild(tempInput);
      }
      setCopiedCredentials(true);
      window.setTimeout(() => setCopiedCredentials(false), 2500);
    } catch {
      setCopiedCredentials(false);
    }
  };

  const isRefreshing =
    activeTab === 'pending' ? isLoadingPending : isLoadingUsers;

  return (
    <div className="mx-auto max-w-5xl px-4 py-10 sm:px-6">
      {/* Header Dasbor Admin */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="font-playful text-3xl font-bold text-[#2B569A] sm:text-4xl">
            Dashboard Administrator
          </h1>
          <p className="font-clean mt-1.5 text-sm text-slate-600 sm:text-base">
            Verifikasi pendaftaran guru, pantau kehadiran login siswa &amp; guru,
            serta bantu reset kata sandi akun sekolah.
          </p>
        </div>
        <div className="flex items-center gap-2 self-start sm:self-auto">
          {lastSyncedAt && (
            <span className="font-clean hidden text-xs text-slate-400 md:inline">
              Sinkron{' '}
              {lastSyncedAt.toLocaleTimeString('id-ID', {
                hour: '2-digit',
                minute: '2-digit',
                second: '2-digit',
              })}
            </span>
          )}
          <button
            type="button"
            onClick={handleManualRefresh}
            disabled={isRefreshing}
            className="font-clean shrink-0 cursor-pointer rounded-full bg-white px-4 py-2 text-xs font-bold text-[#2B569A] shadow-sm ring-1 ring-slate-200 transition hover:bg-[#F3F8FC] disabled:opacity-60"
          >
            {isRefreshing ? 'Memuat...' : '↻ Refresh'}
          </button>
        </div>
      </div>

      {/* Ringkasan Statistik Dasbor */}
      {stats && (
        <div className="mt-6 grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
          <div className="rounded-2xl bg-white p-4 shadow-xs ring-1 ring-slate-100">
            <p className="font-clean text-xs font-semibold text-slate-500">
              Total Siswa
            </p>
            <p className="font-playful mt-1 text-2xl font-bold text-[#2B569A]">
              {stats.users.total_siswa}
            </p>
          </div>
          <div className="rounded-2xl bg-white p-4 shadow-xs ring-1 ring-emerald-100">
            <p className="font-clean flex items-center gap-1.5 text-xs font-semibold text-emerald-700">
              <span className="inline-block h-2 w-2 rounded-full bg-emerald-500" />
              Siswa Online
            </p>
            <p className="font-playful mt-1 text-2xl font-bold text-emerald-600">
              {stats.users.siswa_online ?? 0}
            </p>
          </div>
          <div className="rounded-2xl bg-white p-4 shadow-xs ring-1 ring-slate-100">
            <p className="font-clean text-xs font-semibold text-slate-500">
              Siswa Pernah Login
            </p>
            <p className="font-playful mt-1 text-2xl font-bold text-[#00B5D8]">
              {stats.users.siswa_logged_in ?? 0}
            </p>
          </div>
          <div className="rounded-2xl bg-white p-4 shadow-xs ring-1 ring-slate-100">
            <p className="font-clean text-xs font-semibold text-slate-500">
              Guru Aktif
            </p>
            <p className="font-playful mt-1 text-2xl font-bold text-[#7BB642]">
              {stats.users.guru_active}
            </p>
          </div>
          <div className="rounded-2xl bg-white p-4 shadow-xs ring-1 ring-slate-100">
            <p className="font-clean text-xs font-semibold text-slate-500">
              Guru Menunggu
            </p>
            <p className="font-playful mt-1 text-2xl font-bold text-amber-500">
              {stats.users.guru_pending}
            </p>
          </div>
          <div className="rounded-2xl bg-white p-4 shadow-xs ring-1 ring-slate-100">
            <p className="font-clean text-xs font-semibold text-slate-500">
              Ruang Curhat
            </p>
            <p className="font-playful mt-1 text-2xl font-bold text-[#1E3A6D]">
              {stats.chats.active_rooms}
            </p>
          </div>
        </div>
      )}

      {/* Navigasi Tab Dashboard Admin */}
      <div className="mt-6 flex flex-wrap gap-2 rounded-2xl bg-white p-2 shadow-xs ring-1 ring-slate-200/80">
        <button
          type="button"
          onClick={() => setActiveTab('pending')}
          className={`font-playful flex flex-1 cursor-pointer items-center justify-center gap-2 rounded-xl px-4 py-2.5 text-sm font-bold transition sm:flex-none ${
            activeTab === 'pending'
              ? 'bg-[#2B569A] text-white shadow-sm'
              : 'text-[#2B569A] hover:bg-[#F3F8FC]'
          }`}
        >
          <span>Persetujuan Guru</span>
          <span
            className={`font-clean rounded-full px-2 py-0.5 text-xs font-bold ${
              activeTab === 'pending'
                ? 'bg-white/20 text-white'
                : 'bg-amber-100 text-amber-700'
            }`}
          >
            {teachers.length}
          </span>
        </button>

        <button
          type="button"
          onClick={() => setActiveTab('users')}
          className={`font-playful flex flex-1 cursor-pointer items-center justify-center gap-2 rounded-xl px-4 py-2.5 text-sm font-bold transition sm:flex-none ${
            activeTab === 'users'
              ? 'bg-[#2B569A] text-white shadow-sm'
              : 'text-[#2B569A] hover:bg-[#F3F8FC]'
          }`}
        >
          <span>Pantau Pengguna &amp; Reset Password</span>
          {stats && (
            <span
              className={`font-clean rounded-full px-2 py-0.5 text-xs font-bold ${
                activeTab === 'users'
                  ? 'bg-emerald-400/25 text-white'
                  : 'bg-emerald-100 text-emerald-700'
              }`}
            >
              {(stats.users.siswa_online ?? 0) + (stats.users.guru_online ?? 0)}{' '}
              Online
            </span>
          )}
        </button>
      </div>

      {message && (
        <div className="font-clean mt-4 flex items-center justify-between gap-3 rounded-2xl border border-slate-200 bg-white px-4 py-3 text-sm font-semibold text-[#2B569A] shadow-sm">
          <span>{message}</span>
          <button
            type="button"
            onClick={() => setMessage('')}
            className="cursor-pointer text-xs text-slate-400 hover:text-slate-600"
          >
            ✕
          </button>
        </div>
      )}

      {/* TAB 1: PERSETUJUAN GURU */}
      {activeTab === 'pending' && (
        <div className="mt-6 space-y-3">
          {isLoadingPending ? (
            <div className="flex justify-center py-12">
              <div className="h-8 w-8 animate-spin rounded-full border-4 border-[#2B569A] border-t-transparent" />
            </div>
          ) : teachers.length === 0 ? (
            <div className="rounded-3xl bg-white p-12 text-center shadow-xs ring-1 ring-slate-100">
              <p className="font-playful text-lg font-bold text-[#2B569A]">
                Tidak ada guru menunggu
              </p>
              <p className="font-clean mt-1 text-sm text-slate-500">
                Semua permintaan verifikasi guru sudah diproses. Klik{' '}
                <span className="font-bold">↻ Refresh</span> untuk memeriksa
                ulang.
              </p>
            </div>
          ) : (
            teachers.map((teacher) => (
              <div
                key={teacher.id}
                className="flex flex-col gap-4 rounded-2xl bg-white p-5 shadow-xs ring-1 ring-slate-100 sm:flex-row sm:items-center sm:justify-between"
              >
                <div className="min-w-0">
                  <h2 className="font-playful truncate text-lg font-bold text-[#0F294A]">
                    {teacher.name}
                  </h2>
                  <p className="font-clean text-xs text-slate-500">
                    {teacher.email} • Daftar {formatDate(teacher.created_at)}
                  </p>
                  <div className="font-clean mt-1 flex flex-wrap gap-3 text-xs text-slate-600">
                    <span>
                      NIP:{' '}
                      <span className="font-semibold text-[#2B569A]">
                        {teacher.nip || '-'}
                      </span>
                    </span>
                    <span>
                      Mapel:{' '}
                      <span className="font-semibold text-[#2B569A]">
                        {teacher.subject || '-'}
                      </span>
                    </span>
                  </div>
                </div>
                <div className="flex shrink-0 gap-2">
                  <button
                    type="button"
                    onClick={() => handleReject(teacher)}
                    disabled={actionId === teacher.id}
                    className="font-clean cursor-pointer rounded-full border border-red-200 bg-red-50 px-4 py-2 text-xs font-bold text-red-600 transition hover:bg-red-100 disabled:opacity-50"
                  >
                    Tolak
                  </button>
                  <button
                    type="button"
                    onClick={() => handleApprove(teacher)}
                    disabled={actionId === teacher.id}
                    className="font-clean cursor-pointer rounded-full bg-[#7BB642] px-4 py-2 text-xs font-bold text-white transition hover:bg-[#2B569A] disabled:opacity-50"
                  >
                    {actionId === teacher.id ? 'Memproses...' : 'Setujui'}
                  </button>
                </div>
              </div>
            ))
          )}
        </div>
      )}

      {/* TAB 2: PANTAU PENGGUNA & RESET PASSWORD */}
      {activeTab === 'users' && (
        <div className="mt-6 space-y-4">
          {/* Toolbar Filter & Pencarian */}
          <div className="rounded-2xl bg-white p-4 shadow-xs ring-1 ring-slate-100 sm:p-5">
            <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
              <div className="flex flex-wrap items-center gap-2">
                <span className="font-clean text-xs font-semibold text-slate-500">
                  Peran:
                </span>
                {(
                  [
                    { value: 'all', label: 'Semua' },
                    { value: 'siswa', label: 'Siswa' },
                    { value: 'guru', label: 'Guru' },
                  ] as const
                ).map((item) => (
                  <button
                    key={item.value}
                    type="button"
                    onClick={() => setRoleFilter(item.value)}
                    className={`font-clean cursor-pointer rounded-full px-3.5 py-1.5 text-xs font-bold transition ${
                      roleFilter === item.value
                        ? 'bg-[#2B569A] text-white shadow-xs'
                        : 'bg-[#F3F8FC] text-[#2B569A] hover:bg-[#00B5D8]/15'
                    }`}
                  >
                    {item.label}
                  </button>
                ))}
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <span className="font-clean text-xs font-semibold text-slate-500">
                  Kehadiran:
                </span>
                {(
                  [
                    { value: 'all', label: 'Semua' },
                    { value: 'online', label: 'Sedang Online' },
                    { value: 'logged_in', label: 'Sudah Pernah Login' },
                  ] as const
                ).map((item) => (
                  <button
                    key={item.value}
                    type="button"
                    onClick={() => setPresenceFilter(item.value)}
                    className={`font-clean cursor-pointer rounded-full px-3.5 py-1.5 text-xs font-bold transition ${
                      presenceFilter === item.value
                        ? 'bg-[#00B5D8] text-white shadow-xs'
                        : 'bg-[#F3F8FC] text-[#1E3A6D] hover:bg-[#00B5D8]/15'
                    }`}
                  >
                    {item.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="mt-3 flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
              <div className="relative flex-1">
                <input
                  type="search"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Cari nama, email, NIP, atau mapel..."
                  className="font-clean w-full rounded-full border border-slate-200 bg-[#F8FBFE] px-4 py-2.5 text-sm text-[#0F294A] transition outline-none placeholder:text-slate-400 focus:border-[#00B5D8] focus:bg-white focus:ring-2 focus:ring-[#00B5D8]/20"
                />
              </div>
              <div className="font-clean flex items-center gap-2 text-xs text-slate-500">
                <span className="inline-block h-2 w-2 animate-pulse rounded-full bg-emerald-500" />
                <span>
                  Auto-update 5 dtk • Menampilkan{' '}
                  <strong className="text-[#2B569A]">{users.length}</strong> akun
                </span>
              </div>
            </div>
          </div>

          {usersError && (
            <div className="font-clean rounded-2xl border border-red-200 bg-red-50 px-4 py-3 text-sm font-semibold text-red-600">
              {usersError}
            </div>
          )}

          {/* Daftar Siswa & Guru */}
          {isLoadingUsers ? (
            <div className="flex justify-center py-12">
              <div className="h-8 w-8 animate-spin rounded-full border-4 border-[#2B569A] border-t-transparent" />
            </div>
          ) : users.length === 0 ? (
            <div className="rounded-3xl bg-white p-12 text-center shadow-xs ring-1 ring-slate-100">
              <p className="font-playful text-lg font-bold text-[#2B569A]">
                Tidak ada pengguna yang cocok
              </p>
              <p className="font-clean mt-1 text-sm text-slate-500">
                Coba ubah filter peran, filter kehadiran, atau kata kunci
                pencarian.
              </p>
            </div>
          ) : (
            <div className="space-y-3">
              {users.map((user) => {
                const avatarSrc = resolveMediaUrl(
                  user.avatar_full_url || user.avatar_url,
                );
                const isOnline = Boolean(user.is_online);

                return (
                  <div
                    key={user.id}
                    className="flex flex-col gap-4 rounded-2xl bg-white p-4 shadow-xs ring-1 ring-slate-100 transition hover:ring-[#00B5D8]/40 sm:flex-row sm:items-center sm:justify-between sm:p-5"
                  >
                    <div className="flex min-w-0 items-start gap-3.5">
                      {/* Avatar dengan indikator online */}
                      <div className="relative shrink-0">
                        {avatarSrc ? (
                          <img
                            src={avatarSrc}
                            alt={user.name}
                            className="h-12 w-12 rounded-full object-cover ring-2 ring-slate-100"
                          />
                        ) : (
                          <div
                            className="font-playful flex h-12 w-12 items-center justify-center rounded-full text-sm font-bold text-white"
                            style={{
                              backgroundColor:
                                user.role === 'guru'
                                  ? user.color_theme || '#2B569A'
                                  : user.frame_color || '#00B5D8',
                            }}
                          >
                            {getInitials(user.name)}
                          </div>
                        )}
                        <span
                          title={isOnline ? 'Sedang Online' : 'Offline'}
                          className={`absolute -right-0.5 -bottom-0.5 h-3.5 w-3.5 rounded-full border-2 border-white ${
                            isOnline ? 'bg-emerald-500' : 'bg-slate-300'
                          }`}
                        />
                      </div>

                      {/* Info Pengguna */}
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <h2 className="font-playful truncate text-base font-bold text-[#0F294A] sm:text-lg">
                            {user.name}
                          </h2>

                          {/* Badge Online / Offline */}
                          <span
                            className={`font-clean inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-[11px] font-bold ${
                              isOnline
                                ? 'bg-emerald-50 text-emerald-700 ring-1 ring-emerald-200'
                                : 'bg-slate-100 text-slate-500 ring-1 ring-slate-200'
                            }`}
                          >
                            <span
                              className={`h-1.5 w-1.5 rounded-full ${
                                isOnline ? 'bg-emerald-500' : 'bg-slate-400'
                              }`}
                            />
                            {isOnline ? 'Online' : 'Offline'}
                          </span>

                          {/* Badge Peran */}
                          <span
                            className={`font-clean rounded-full px-2.5 py-0.5 text-[11px] font-bold ${
                              user.role === 'siswa'
                                ? 'bg-[#00B5D8]/12 text-[#0F5E78]'
                                : 'bg-[#2B569A]/12 text-[#2B569A]'
                            }`}
                          >
                            {user.role === 'siswa'
                              ? user.kelas
                                ? `Siswa • Kelas ${user.kelas}`
                                : 'Siswa'
                              : 'Guru'}
                          </span>

                          {/* Badge Status Non-Aktif */}
                          {user.status === 'pending' && (
                            <span className="font-clean rounded-full bg-amber-50 px-2.5 py-0.5 text-[11px] font-bold text-amber-700 ring-1 ring-amber-200">
                              Menunggu Persetujuan
                            </span>
                          )}
                          {user.status === 'rejected' && (
                            <span className="font-clean rounded-full bg-red-50 px-2.5 py-0.5 text-[11px] font-bold text-red-600 ring-1 ring-red-200">
                              Ditolak
                            </span>
                          )}
                        </div>

                        <p className="font-clean mt-0.5 truncate text-xs text-slate-500">
                          {user.email}
                        </p>

                        <div className="font-clean mt-1.5 flex flex-wrap gap-x-4 gap-y-1 text-xs text-slate-600">
                          <span>
                            Terakhir Aktif / Login:{' '}
                            <span
                              className={`font-semibold ${
                                user.last_seen_at
                                  ? 'text-[#1E3A6D]'
                                  : 'text-slate-400 italic'
                              }`}
                            >
                              {formatLastSeen(user.last_seen_at)}
                            </span>
                          </span>
                          {user.role === 'guru' && user.nip && (
                            <span>
                              NIP:{' '}
                              <span className="font-semibold text-[#2B569A]">
                                {user.nip}
                              </span>
                            </span>
                          )}
                          {user.role === 'guru' && user.subject && (
                            <span>
                              Mapel:{' '}
                              <span className="font-semibold text-[#2B569A]">
                                {user.subject}
                              </span>
                            </span>
                          )}
                        </div>
                      </div>
                    </div>

                    {/* Aksi Reset Password */}
                    <div className="flex shrink-0 items-center justify-end">
                      <button
                        type="button"
                        onClick={() => openResetModal(user)}
                        className="font-clean cursor-pointer rounded-full bg-[#2B569A] px-4 py-2 text-xs font-bold text-white shadow-xs transition hover:bg-[#00B5D8]"
                      >
                        🔑 Reset Password
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* MODAL RESET PASSWORD */}
      {resetTarget && (
        <div className="fixed inset-0 z-[100] flex items-center justify-center bg-[#0F294A]/60 p-4 backdrop-blur-sm">
          <div className="w-full max-w-md rounded-[2rem] bg-white p-6 shadow-2xl sm:p-7">
            <div className="flex items-start justify-between gap-3">
              <div>
                <h3 className="font-playful text-xl font-bold text-[#2B569A]">
                  {resetSuccess
                    ? 'Password Berhasil Diatur Ulang'
                    : 'Reset Password Pengguna'}
                </h3>
                <p className="font-clean mt-1 text-xs text-slate-500">
                  {resetTarget.name} • {resetTarget.email}
                </p>
              </div>
              <button
                type="button"
                onClick={closeResetModal}
                disabled={isResetting}
                aria-label="Tutup modal"
                className="cursor-pointer rounded-full p-1.5 text-slate-400 transition hover:bg-slate-100 hover:text-slate-600"
              >
                ✕
              </button>
            </div>

            {resetSuccess ? (
              <div className="mt-5">
                <div className="rounded-2xl border border-emerald-200 bg-emerald-50/80 p-4">
                  <p className="font-clean text-xs font-bold text-emerald-700">
                    ✓ Kredensial Baru Siap Diberikan ke Pengguna
                  </p>
                  <div className="font-clean mt-3 space-y-2 text-sm text-[#0F294A]">
                    <div className="flex justify-between gap-2">
                      <span className="text-slate-500">Nama</span>
                      <span className="text-right font-bold">
                        {resetSuccess.user.name}
                      </span>
                    </div>
                    <div className="flex justify-between gap-2">
                      <span className="text-slate-500">Email</span>
                      <span className="text-right font-semibold">
                        {resetSuccess.user.email}
                      </span>
                    </div>
                    <div className="flex items-center justify-between gap-2 border-t border-emerald-200/80 pt-2">
                      <span className="text-slate-500">Password Baru</span>
                      <span className="rounded-lg bg-white px-2.5 py-1 font-mono text-sm font-bold text-[#2B569A] ring-1 ring-emerald-200">
                        {resetSuccess.newPassword}
                      </span>
                    </div>
                  </div>
                </div>

                <p className="font-clean mt-3 text-xs leading-relaxed text-slate-500">
                  Notifikasi sistem juga telah dikirim ke akun{' '}
                  <strong className="text-[#1E3A6D]">
                    {resetSuccess.user.name}
                  </strong>
                  . Pastikan untuk menyalin kredensial di atas sebelum menutup
                  jendela ini.
                </p>

                <div className="mt-5 flex flex-col gap-2 sm:flex-row">
                  <button
                    type="button"
                    onClick={handleCopyCredentials}
                    className="font-playful flex-1 cursor-pointer rounded-full bg-[#00B5D8] px-5 py-2.5 text-sm font-bold text-white shadow-sm transition hover:bg-[#2B569A]"
                  >
                    {copiedCredentials
                      ? '✓ Kredensial Tersalin!'
                      : '📋 Salin Kredensial'}
                  </button>
                  <button
                    type="button"
                    onClick={closeResetModal}
                    className="font-clean cursor-pointer rounded-full border border-slate-200 bg-white px-5 py-2.5 text-sm font-bold text-slate-600 transition hover:bg-slate-50"
                  >
                    Tutup
                  </button>
                </div>
              </div>
            ) : (
              <form onSubmit={handleSubmitResetPassword} className="mt-5">
                <div className="rounded-2xl bg-[#F3F8FC] p-3.5 text-xs text-slate-600">
                  <span className="font-semibold text-[#2B569A]">
                    Peran Akun:
                  </span>{' '}
                  {resetTarget.role === 'siswa'
                    ? resetTarget.kelas
                      ? `Siswa Kelas ${resetTarget.kelas}`
                      : 'Siswa'
                    : `Guru${resetTarget.nip ? ` (NIP: ${resetTarget.nip})` : ''}`}
                </div>

                <div className="mt-4">
                  <div className="mb-1.5 flex items-center justify-between gap-2">
                    <label
                      htmlFor="admin-reset-password-input"
                      className="font-clean text-xs font-semibold text-[#1E3A6D]"
                    >
                      Password Baru (minimal 6 karakter)
                    </label>
                    <button
                      type="button"
                      onClick={handleGenerateRandomPassword}
                      className="font-clean cursor-pointer rounded-full bg-[#7BB642]/15 px-3 py-1 text-[11px] font-bold text-[#4B7A1E] transition hover:bg-[#7BB642]/25"
                    >
                      ✨ Buat Password Acak
                    </button>
                  </div>

                  <div className="relative flex items-center">
                    <input
                      id="admin-reset-password-input"
                      type={showNewPassword ? 'text' : 'password'}
                      value={newPassword}
                      onChange={(e) => {
                        setNewPassword(e.target.value);
                        if (resetError) setResetError('');
                      }}
                      placeholder="Contoh: SDN03-4829"
                      minLength={6}
                      required
                      autoComplete="new-password"
                      className="font-clean w-full rounded-full border border-slate-200 bg-white px-4 py-2.5 pr-12 text-sm text-[#0F294A] transition outline-none placeholder:text-slate-300 focus:border-[#00B5D8] focus:ring-2 focus:ring-[#00B5D8]/25"
                    />
                    <button
                      type="button"
                      onClick={() => setShowNewPassword((prev) => !prev)}
                      aria-label={
                        showNewPassword
                          ? 'Sembunyikan password'
                          : 'Tampilkan password'
                      }
                      className="absolute right-3.5 flex cursor-pointer items-center justify-center text-slate-400 transition hover:text-[#2B569A]"
                    >
                      {showNewPassword ? (
                        <svg
                          width="18"
                          height="18"
                          viewBox="0 0 24 24"
                          fill="none"
                          stroke="currentColor"
                          strokeWidth="2"
                          strokeLinecap="round"
                          strokeLinejoin="round"
                        >
                          <path d="M17.94 17.94A10.07 10.07 0 0 1 12 20c-7 0-11-8-11-8a18.45 18.45 0 0 1 5.06-5.94" />
                          <path d="M9.9 4.24A9.12 9.12 0 0 1 12 4c7 0 11 8 11 8a18.5 18.5 0 0 1-2.16 3.19" />
                          <line x1="1" y1="1" x2="23" y2="23" />
                        </svg>
                      ) : (
                        <svg
                          width="18"
                          height="18"
                          viewBox="0 0 24 24"
                          fill="none"
                          stroke="currentColor"
                          strokeWidth="2"
                          strokeLinecap="round"
                          strokeLinejoin="round"
                        >
                          <path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z" />
                          <circle cx="12" cy="12" r="3" />
                        </svg>
                      )}
                    </button>
                  </div>
                </div>

                {resetError && (
                  <div className="font-clean mt-3 rounded-xl bg-red-50 px-3.5 py-2 text-xs font-semibold text-red-600 ring-1 ring-red-200">
                    {resetError}
                  </div>
                )}

                <div className="mt-6 flex items-center justify-end gap-2">
                  <button
                    type="button"
                    onClick={closeResetModal}
                    disabled={isResetting}
                    className="font-clean cursor-pointer rounded-full border border-slate-200 bg-white px-4 py-2.5 text-xs font-bold text-slate-600 transition hover:bg-slate-50 disabled:opacity-50"
                  >
                    Batal
                  </button>
                  <button
                    type="submit"
                    disabled={isResetting}
                    className="font-playful cursor-pointer rounded-full bg-[#2B569A] px-5 py-2.5 text-xs font-bold text-white shadow-sm transition hover:bg-[#00B5D8] disabled:opacity-60"
                  >
                    {isResetting ? 'Menyimpan...' : 'Simpan Password Baru'}
                  </button>
                </div>
              </form>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

export default AdminPendingPage;
