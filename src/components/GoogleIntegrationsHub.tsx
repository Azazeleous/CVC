import { useEffect, useState } from 'react';
import {
  Calendar,
  CheckSquare,
  ExternalLink,
  FileSpreadsheet,
  FileText,
  FolderOpen,
  FormInput,
  LogOut,
  Mail,
  Presentation,
  Search,
  Send,
  ShieldAlert,
  Sparkles,
  Trash2,
  Upload,
  UserCheck,
  Video,
} from 'lucide-react';
import {
  createCalendarEvent,
  createExecutiveSlidesDeck,
  createFieldOpsAuditForm,
  createGoogleMeetSpace,
  createGoogleTask,
  createProvenanceGoogleDoc,
  deleteDriveFile,
  exportRowsToGoogleSheet,
  fetchGoogleProfile,
  initWorkspaceAuth,
  listCalendarEvents,
  listDefaultTasks,
  listDriveFiles,
  listRecentGmailMessages,
  openGoogleDrivePicker,
  readSpreadsheetPreview,
  sendGmailMessage,
  signInWithGoogleWorkspace,
  signOutGoogleWorkspace,
  toggleGoogleTask,
  uploadJsonToDrive,
  type CalendarEventSummary,
  type DriveFileSummary,
  type GmailMessageSummary,
  type PeopleProfileResult,
  type TaskSummary,
  type WorkspaceAuthSnapshot,
} from '../modules/GoogleWorkspaceEngine';
import { algebraicMatrixAnomalyEngine } from '../modules/AlgebraicMatrixAnomalyEngine';
import { goldenSpacetimeBridgeBus } from '../modules/GoldenSpacetimeBridgeEngine';

type HubTabId = 'ai-people' | 'drive' | 'docs-suite' | 'schedule' | 'gmail';

interface PendingConfirmation {
  title: string;
  description: string;
  confirmLabel: string;
  action: () => Promise<void>;
}

interface SearchSource {
  title: string;
  uri: string;
}

export function GoogleIntegrationsHub() {
  const [authSnap, setAuthSnap] = useState<WorkspaceAuthSnapshot>({
    user: null,
    hasToken: false,
    needsAuth: true,
    email: null,
    displayName: null,
    photoURL: null,
  });
  const [activeTab, setActiveTab] = useState<HubTabId>('ai-people');
  const [busyMsg, setBusyMsg] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [statusNotice, setStatusNotice] = useState<string | null>(null);
  const [confirmation, setConfirmation] = useState<PendingConfirmation | null>(null);

  // People + Gemini Workspace state
  const [profile, setProfile] = useState<PeopleProfileResult | null>(null);
  const [searchQuery, setSearchQuery] = useState('EU AI Act 2026 logistics compliance and multi-cloud encryption standards');
  const [searchAnswer, setSearchAnswer] = useState<string | null>(null);
  const [searchSources, setSearchSources] = useState<SearchSource[]>([]);
  const [embedQuery, setEmbedQuery] = useState('Exponential latency spike on transpacific corridor with Lie commutator instability');
  const [embedRanked, setEmbedRanked] = useState<Array<{ label: string; similarity: number }>>([]);

  // Drive & Picker state
  const [driveFiles, setDriveFiles] = useState<DriveFileSummary[]>([]);
  const [pickedFile, setPickedFile] = useState<DriveFileSummary | null>(null);

  // Sheets/Docs/Slides/Forms state
  const [lastSheet, setLastSheet] = useState<{ spreadsheetId: string; spreadsheetUrl: string; sheetTitle: string } | null>(null);
  const [sheetPreview, setSheetPreview] = useState<{ title: string; sheetTitle: string; values: string[][] } | null>(null);
  const [lastDocUrl, setLastDocUrl] = useState<string | null>(null);
  const [lastSlidesUrl, setLastSlidesUrl] = useState<string | null>(null);
  const [lastFormUri, setLastFormUri] = useState<string | null>(null);

  // Calendar/Tasks/Meet state
  const [events, setEvents] = useState<CalendarEventSummary[]>([]);
  const [taskListId, setTaskListId] = useState('@default');
  const [tasks, setTasks] = useState<TaskSummary[]>([]);
  const [newTaskTitle, setNewTaskTitle] = useState('Verify RS(n,k) parity & Routhian Poincaré invariant torus');
  const [meetSpace, setMeetSpace] = useState<{ meetingUri: string; meetingCode: string } | null>(null);

  // Gmail state
  const [gmailMsgs, setGmailMsgs] = useState<GmailMessageSummary[]>([]);
  const [emailTo, setEmailTo] = useState('');
  const [emailSubject, setEmailSubject] = useState('Nexus AXS Symplectic & Anomaly Audit Briefing');
  const [emailBody, setEmailBody] = useState('');

  useEffect(() => {
    const unsub = initWorkspaceAuth((snap) => {
      setAuthSnap(snap);
      if (snap.email && !emailTo) {
        setEmailTo(snap.email);
      }
    });
    return unsub;
  }, [emailTo]);

  const runAction = async (label: string, fn: () => Promise<void>) => {
    setBusyMsg(label);
    setErrorMsg(null);
    try {
      await fn();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : String(err));
    } finally {
      setBusyMsg(null);
    }
  };

  const handleSignIn = () => {
    void runAction('Signing in with Google Workspace...', async () => {
      const snap = await signInWithGoogleWorkspace();
      setAuthSnap(snap);
      setStatusNotice(`Authenticated Workspace session as ${snap.email || 'Google user'}.`);
    });
  };

  const handleSignOut = () => {
    void runAction('Signing out...', async () => {
      await signOutGoogleWorkspace();
      setDriveFiles([]);
      setEvents([]);
      setTasks([]);
      setGmailMsgs([]);
      setProfile(null);
      setStatusNotice('Signed out cleanly and cleared in-memory OAuth token.');
    });
  };

  const requireConfirm = (cfg: PendingConfirmation) => {
    setConfirmation(cfg);
  };

  const buildSnapshotSummary = () => {
    const alg = algebraicMatrixAnomalyEngine.getSnapshot();
    const bridge = goldenSpacetimeBridgeBus.getState();
    return {
      alg,
      bridge,
      text: [
        `Solver: ${bridge.activeSolver.toUpperCase()} | Gauge: ${bridge.gaugeMode.toUpperCase()}`,
        `Canonical Lz: ${bridge.liveSandbox.LCanZ0.toFixed(5)} | RelErr(E): ${(bridge.liveSandbox.conservationRows[0]?.relErrEnergy ?? 0).toExponential(3)}`,
        `Poly-Exp Trend Alpha: ${alg.trendFit.alpha} | R^2: ${alg.trendFit.rSquared} | Lyapunov: ${alg.trendFit.lyapunovExponent}`,
        `Spectral Condition k(H): ${alg.spectralConditionNumber} | Lie Commutator ||[J,H]||_F: ${alg.commutatorFrobeniusNorm}`,
        `GF(256) Parity: 0x${alg.galoisParityHex} | Latest Severity: ${alg.latestSeverity}`,
      ],
    };
  };

  return (
    <div className="space-y-5 font-mono text-xs text-slate-100 relative">
      {/* Auth Header */}
      <div className="p-4 rounded-2xl bg-slate-900/90 border border-cyan-400/30 flex flex-wrap items-center justify-between gap-3">
        <div>
          <div className="text-sm font-bold text-cyan-200">
            GOOGLE WORKSPACE &amp; GEMINI ENTERPRISE INTEGRATIONS HUB
          </div>
          <div className="text-[11px] text-slate-400">
            Live client OAuth (in-memory token only) · People, Drive, Picker, Sheets, Docs, Slides, Forms, Calendar, Gmail, Tasks, Meet
          </div>
        </div>

        {!authSnap.hasToken ? (
          <button
            type="button"
            onClick={handleSignIn}
            className="inline-flex items-center gap-2.5 px-4 py-2 rounded-full bg-white text-[#1f1f1f] font-sans text-sm font-medium border border-[#747775] hover:bg-slate-100 transition-colors shadow cursor-pointer"
          >
            <svg width="18" height="18" viewBox="0 0 48 48" aria-hidden="true">
              <path fill="#EA4335" d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z" />
              <path fill="#4285F4" d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z" />
              <path fill="#FBBC05" d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z" />
              <path fill="#34A853" d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z" />
            </svg>
            Sign in with Google
          </button>
        ) : (
          <div className="flex items-center gap-3">
            <div className="px-3 py-1.5 rounded-xl bg-emerald-500/15 border border-emerald-400/40 text-emerald-200 text-[11px]">
              {authSnap.email || authSnap.displayName || 'Workspace Connected'}
            </div>
            <button
              type="button"
              onClick={handleSignOut}
              className="px-3 py-1.5 rounded-xl bg-white/10 border border-white/20 text-slate-200 hover:bg-white/20 flex items-center gap-1.5 cursor-pointer"
            >
              <LogOut className="w-3.5 h-3.5" /> Sign Out
            </button>
          </div>
        )}
      </div>

      {busyMsg && (
        <div className="px-3 py-2 rounded-xl bg-cyan-500/15 border border-cyan-400/40 text-cyan-200">
          {busyMsg}
        </div>
      )}
      {statusNotice && (
        <div className="px-3 py-2 rounded-xl bg-emerald-500/15 border border-emerald-400/40 text-emerald-200">
          {statusNotice}
        </div>
      )}
      {errorMsg && (
        <div className="px-3 py-2 rounded-xl bg-rose-500/15 border border-rose-400/40 text-rose-200">
          {errorMsg}
        </div>
      )}

      {/* Navigation Tabs */}
      <div className="flex flex-wrap gap-1.5 border-b border-white/10 pb-2">
        {([
          { id: 'ai-people', label: 'People & Gemini Search/Embed' },
          { id: 'drive', label: 'Drive & Picker' },
          { id: 'docs-suite', label: 'Sheets · Docs · Slides · Forms' },
          { id: 'schedule', label: 'Calendar · Tasks · Meet' },
          { id: 'gmail', label: 'Gmail Briefing' },
        ] as const).map((t) => (
          <button
            key={t.id}
            type="button"
            onClick={() => setActiveTab(t.id)}
            className={`px-3 py-1.5 rounded-lg font-bold transition-colors cursor-pointer ${
              activeTab === t.id
                ? 'bg-cyan-500 text-slate-950'
                : 'bg-white/5 text-slate-300 hover:bg-white/10'
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      {/* Tab 1: People + Gemini Search Grounding + Embedding 2 */}
      {activeTab === 'ai-people' && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          <div className="p-4 rounded-2xl bg-black/70 border border-white/10 space-y-3">
            <div className="flex items-center justify-between">
              <span className="font-bold text-cyan-200 flex items-center gap-1.5">
                <UserCheck className="w-4 h-4 text-cyan-400" /> GOOGLE PEOPLE PROFILE &amp; GEMINI EMBEDDING 2
              </span>
              <button
                type="button"
                disabled={!authSnap.hasToken}
                onClick={() =>
                  void runAction('Fetching Google People profile...', async () => {
                    const res = await fetchGoogleProfile();
                    setProfile(res);
                  })
                }
                className="px-3 py-1 rounded-lg bg-cyan-500/20 border border-cyan-400/40 text-cyan-200 disabled:opacity-40 cursor-pointer"
              >
                Load People Profile
              </button>
            </div>

            {profile && (
              <div className="p-3 rounded-xl bg-slate-900/90 border border-white/10 flex items-center gap-3">
                {profile.photoUrl && (
                  <img src={profile.photoUrl} alt={profile.displayName} className="w-10 h-10 rounded-full border border-cyan-400/40" />
                )}
                <div>
                  <div className="font-bold text-white">{profile.displayName}</div>
                  <div className="text-slate-400">{profile.primaryEmail}</div>
                </div>
              </div>
            )}

            <div className="pt-2 border-t border-white/10 space-y-2">
              <div className="text-slate-300 font-bold">Gemini Embedding 2 Semantic Incident Matching</div>
              <div className="flex gap-2">
                <input
                  type="text"
                  value={embedQuery}
                  onChange={(e) => setEmbedQuery(e.target.value)}
                  className="flex-1 bg-slate-950 border border-white/15 rounded-lg px-2.5 py-1.5 text-white"
                />
                <button
                  type="button"
                  onClick={() =>
                    void runAction('Computing gemini-embedding-2 cosine similarities...', async () => {
                      const res = await fetch('/api/gemini/embed-similarity', {
                        method: 'POST',
                        headers: { 'Content-Type': 'application/json' },
                        body: JSON.stringify({ queryText: embedQuery }),
                      });
                      const json = await res.json();
                      if (!res.ok || !json.success) throw new Error(json.error || 'Embedding error');
                      setEmbedRanked(json.ranked || []);
                    })
                  }
                  className="px-3 py-1.5 rounded-lg bg-fuchsia-500 text-slate-950 font-bold cursor-pointer"
                >
                  Rank Playbooks
                </button>
              </div>
              {embedRanked.length > 0 && (
                <div className="space-y-1.5">
                  {embedRanked.map((item) => (
                    <div key={item.label} className="flex items-center justify-between p-2 rounded-lg bg-white/5 text-[11px]">
                      <span className="text-slate-200 pr-2">{item.label}</span>
                      <span className="text-emerald-300 font-bold shrink-0">{(item.similarity * 100).toFixed(1)}%</span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>

          <div className="p-4 rounded-2xl bg-black/70 border border-white/10 space-y-3">
            <div className="font-bold text-emerald-200 flex items-center gap-1.5">
              <Search className="w-4 h-4 text-emerald-400" /> GEMINI 4 HYDROGEN · LIVE GOOGLE SEARCH GROUNDING
            </div>
            <div className="flex gap-2">
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                className="flex-1 bg-slate-950 border border-white/15 rounded-lg px-2.5 py-1.5 text-white"
              />
              <button
                type="button"
                onClick={() =>
                  void runAction('Querying Gemini 4 Hydrogen with Google Search Grounding...', async () => {
                    const res = await fetch('/api/gemini/search-grounding', {
                      method: 'POST',
                      headers: { 'Content-Type': 'application/json' },
                      body: JSON.stringify({ query: searchQuery }),
                    });
                    const json = await res.json();
                    if (!res.ok || !json.success) throw new Error(json.error || 'Search grounding error');
                    setSearchAnswer(json.text);
                    setSearchSources(json.sources || []);
                  })
                }
                className="px-3 py-1.5 rounded-lg bg-emerald-500 text-slate-950 font-bold flex items-center gap-1 cursor-pointer"
              >
                <Sparkles className="w-3.5 h-3.5" /> Grounded Query
              </button>
            </div>
            {searchAnswer && (
              <div className="p-3 rounded-xl bg-slate-950 border border-white/10 max-h-48 overflow-y-auto space-y-2 text-[11px]">
                <div className="whitespace-pre-wrap text-slate-200">{searchAnswer}</div>
                {searchSources.length > 0 && (
                  <div className="border-t border-white/10 pt-2 space-y-1">
                    <div className="text-slate-400 font-bold">Grounding Sources:</div>
                    {searchSources.map((s) => (
                      <a
                        key={s.uri}
                        href={s.uri}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="flex items-center gap-1 text-cyan-300 hover:underline truncate"
                      >
                        <ExternalLink className="w-3 h-3 shrink-0" /> {s.title}
                      </a>
                    ))}
                  </div>
                )}
              </div>
            )}
          </div>
        </div>
      )}

      {/* Tab 2: Drive & Google Picker */}
      {activeTab === 'drive' && (
        <div className="p-4 rounded-2xl bg-black/70 border border-white/10 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="font-bold text-cyan-200 flex items-center gap-1.5">
              <FolderOpen className="w-4 h-4 text-cyan-400" /> GOOGLE DRIVE &amp; INTERACTIVE PICKER
            </span>
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                disabled={!authSnap.hasToken}
                onClick={() =>
                  void runAction('Listing Drive files...', async () => {
                    const files = await listDriveFiles(12);
                    setDriveFiles(files);
                  })
                }
                className="px-3 py-1.5 rounded-lg bg-white/10 border border-white/20 text-white disabled:opacity-40 cursor-pointer"
              >
                Refresh Drive Files
              </button>
              <button
                type="button"
                disabled={!authSnap.hasToken}
                onClick={() =>
                  void runAction('Opening Google Picker...', async () => {
                    const picked = await openGoogleDrivePicker();
                    setPickedFile(picked);
                    if (picked) setStatusNotice(`Picked Drive file: ${picked.name}`);
                  })
                }
                className="px-3 py-1.5 rounded-lg bg-cyan-500/20 border border-cyan-400/40 text-cyan-200 disabled:opacity-40 cursor-pointer"
              >
                Open Google Picker
              </button>
              <button
                type="button"
                disabled={!authSnap.hasToken}
                onClick={() => {
                  const snapData = buildSnapshotSummary();
                  const filename = `nexus-axs-snapshot-${Date.now()}.json`;
                  requireConfirm({
                    title: 'Confirm Google Drive Upload',
                    description: `Upload encrypted & algebraic telemetry JSON "${filename}" (${snapData.alg.points.length} state vectors) to your Google Drive?`,
                    confirmLabel: 'Upload to Drive',
                    action: async () => {
                      await runAction('Uploading telemetry snapshot to Drive...', async () => {
                        const uploaded = await uploadJsonToDrive(filename, {
                          exportedAt: new Date().toISOString(),
                          symplecticSolver: snapData.bridge.activeSolver,
                          gaugeMode: snapData.bridge.gaugeMode,
                          canonicalLz: snapData.bridge.liveSandbox.LCanZ0,
                          algebraicAnomaly: snapData.alg,
                        });
                        setStatusNotice(`Uploaded ${uploaded.name} to Google Drive.`);
                        const files = await listDriveFiles(12);
                        setDriveFiles(files);
                      });
                    },
                  });
                }}
                className="px-3 py-1.5 rounded-lg bg-emerald-500 text-slate-950 font-bold disabled:opacity-40 flex items-center gap-1 cursor-pointer"
              >
                <Upload className="w-3.5 h-3.5" /> Upload JSON Snapshot
              </button>
            </div>
          </div>

          {pickedFile && (
            <div className="p-2.5 rounded-xl bg-cyan-500/15 border border-cyan-400/40 text-cyan-100">
              Picker Selection: {pickedFile.name} ({pickedFile.mimeType})
            </div>
          )}

          <div className="space-y-1.5 max-h-56 overflow-y-auto">
            {driveFiles.map((file) => (
              <div key={file.id} className="flex items-center justify-between p-2.5 rounded-xl bg-slate-900/90 border border-white/10">
                <div className="min-w-0 pr-3">
                  <div className="text-white font-semibold truncate">{file.name}</div>
                  <div className="text-[10px] text-slate-400 truncate">{file.mimeType}</div>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  {file.webViewLink && (
                    <a
                      href={file.webViewLink}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="px-2 py-1 rounded bg-white/10 text-cyan-300 hover:bg-white/20"
                    >
                      Open
                    </a>
                  )}
                  <button
                    type="button"
                    onClick={() =>
                      requireConfirm({
                        title: 'Confirm Drive File Deletion',
                        description: `Permanently delete "${file.name}" from Google Drive?`,
                        confirmLabel: 'Delete File',
                        action: async () => {
                          await runAction(`Deleting ${file.name}...`, async () => {
                            await deleteDriveFile(file.id);
                            setDriveFiles((prev) => prev.filter((f) => f.id !== file.id));
                            setStatusNotice(`Deleted ${file.name} from Google Drive.`);
                          });
                        },
                      })
                    }
                    className="p-1.5 rounded bg-rose-500/20 text-rose-300 hover:bg-rose-500/30 cursor-pointer"
                    title="Delete Drive file"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Tab 3: Sheets / Docs / Slides / Forms */}
      {activeTab === 'docs-suite' && (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div className="p-4 rounded-2xl bg-black/70 border border-white/10 space-y-3">
            <div className="font-bold text-emerald-200 flex items-center gap-1.5">
              <FileSpreadsheet className="w-4 h-4 text-emerald-400" /> GOOGLE SHEETS TELEMETRY EXPORT
            </div>
            <p className="text-[11px] text-slate-400">
              Creates a real Google Sheet with exact returned tab metadata (never hardcoded Sheet1) populated with live 6D anomaly vectors &amp; Poincaré invariants.
            </p>
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                disabled={!authSnap.hasToken}
                onClick={() => {
                  const { alg } = buildSnapshotSummary();
                  const title = `Nexus AXS Algebraic Audit (${new Date().toISOString().slice(0, 16)})`;
                  requireConfirm({
                    title: 'Create Google Sheet Export',
                    description: `Create spreadsheet "${title}" with ${alg.points.length} telemetry rows in your Google Drive?`,
                    confirmLabel: 'Create Sheet',
                    action: async () => {
                      await runAction('Exporting rows to Google Sheets...', async () => {
                        const headers = ['Step', 'Corridor', 'CompositeScalar', 'FittedPolyExp', 'MahalanobisD', 'ResidualZ', 'GF256_Tag', 'Severity'];
                        const rows = alg.points.map((p) => [
                          p.step,
                          p.corridor,
                          p.compositeScalar,
                          p.fittedPolyExp,
                          p.mahalanobisD,
                          p.residualZ,
                          p.galoisTagHex,
                          p.severity,
                        ]);
                        const res = await exportRowsToGoogleSheet(title, headers, rows);
                        setLastSheet(res);
                        setStatusNotice(`Exported Sheet tab "${res.sheetTitle}" cleanly.`);
                      });
                    },
                  });
                }}
                className="px-3 py-1.5 rounded-lg bg-emerald-500 text-slate-950 font-bold disabled:opacity-40 cursor-pointer"
              >
                Export Anomaly Table to Sheets
              </button>
              {lastSheet && (
                <button
                  type="button"
                  onClick={() =>
                    void runAction('Reading Sheet preview...', async () => {
                      const prev = await readSpreadsheetPreview(lastSheet.spreadsheetId);
                      setSheetPreview(prev);
                    })
                  }
                  className="px-3 py-1.5 rounded-lg bg-white/10 text-cyan-200 cursor-pointer"
                >
                  Preview Sheet Rows
                </button>
              )}
            </div>
            {lastSheet && (
              <a
                href={lastSheet.spreadsheetUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1 text-emerald-300 hover:underline"
              >
                <ExternalLink className="w-3.5 h-3.5" /> Open {lastSheet.sheetTitle}
              </a>
            )}
            {sheetPreview && (
              <div className="max-h-28 overflow-auto bg-slate-950 p-2 rounded border border-white/10 text-[10px]">
                {sheetPreview.values.slice(0, 5).map((r, i) => (
                  <div key={i} className="truncate text-slate-300">{r.join(' | ')}</div>
                ))}
              </div>
            )}
          </div>

          <div className="p-4 rounded-2xl bg-black/70 border border-white/10 space-y-3">
            <div className="font-bold text-cyan-200">GOOGLE DOCS · SLIDES · FORMS PROVENANCE</div>
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                disabled={!authSnap.hasToken}
                onClick={() => {
                  const summary = buildSnapshotSummary();
                  const title = `Nexus Provenance Audit ${new Date().toISOString().slice(0, 16)}`;
                  requireConfirm({
                    title: 'Create Google Doc Report',
                    description: `Generate provenance report "${title}" in Google Docs?`,
                    confirmLabel: 'Create Doc',
                    action: async () => {
                      await runAction('Creating Google Doc report...', async () => {
                        const doc = await createProvenanceGoogleDoc(title, `${title}\n\n${summary.text.join('\n')}`);
                        setLastDocUrl(doc.url);
                        setStatusNotice('Google Doc report created.');
                      });
                    },
                  });
                }}
                className="px-3 py-1.5 rounded-lg bg-cyan-500/20 border border-cyan-400/40 text-cyan-200 disabled:opacity-40 flex items-center gap-1.5 cursor-pointer"
              >
                <FileText className="w-3.5 h-3.5" /> Create Google Doc
              </button>

              <button
                type="button"
                disabled={!authSnap.hasToken}
                onClick={() => {
                  const summary = buildSnapshotSummary();
                  const title = `Nexus AXS Executive Deck ${new Date().toISOString().slice(0, 10)}`;
                  requireConfirm({
                    title: 'Create Google Slides Deck',
                    description: `Generate Google Slides executive deck "${title}"?`,
                    confirmLabel: 'Create Slides',
                    action: async () => {
                      await runAction('Building Google Slides presentation...', async () => {
                        const deck = await createExecutiveSlidesDeck(title, summary.text);
                        setLastSlidesUrl(deck.url);
                        setStatusNotice('Google Slides presentation created.');
                      });
                    },
                  });
                }}
                className="px-3 py-1.5 rounded-lg bg-amber-500/20 border border-amber-400/40 text-amber-200 disabled:opacity-40 flex items-center gap-1.5 cursor-pointer"
              >
                <Presentation className="w-3.5 h-3.5" /> Create Slides Deck
              </button>

              <button
                type="button"
                disabled={!authSnap.hasToken}
                onClick={() => {
                  const title = `Field Ops RS Parity Audit Form ${new Date().toISOString().slice(0, 10)}`;
                  requireConfirm({
                    title: 'Create Google Form',
                    description: `Create two-question field audit checklist "${title}" in Google Forms?`,
                    confirmLabel: 'Create Form',
                    action: async () => {
                      await runAction('Creating Google Form...', async () => {
                        const form = await createFieldOpsAuditForm(title);
                        setLastFormUri(form.responderUri);
                        setStatusNotice('Google Form audit checklist created.');
                      });
                    },
                  });
                }}
                className="px-3 py-1.5 rounded-lg bg-fuchsia-500/20 border border-fuchsia-400/40 text-fuchsia-200 disabled:opacity-40 flex items-center gap-1.5 cursor-pointer"
              >
                <FormInput className="w-3.5 h-3.5" /> Create Audit Form
              </button>
            </div>

            <div className="space-y-1 text-[11px]">
              {lastDocUrl && (
                <a href={lastDocUrl} target="_blank" rel="noopener noreferrer" className="block text-cyan-300 hover:underline">
                  Open Generated Google Doc ↗
                </a>
              )}
              {lastSlidesUrl && (
                <a href={lastSlidesUrl} target="_blank" rel="noopener noreferrer" className="block text-amber-300 hover:underline">
                  Open Generated Google Slides ↗
                </a>
              )}
              {lastFormUri && (
                <a href={lastFormUri} target="_blank" rel="noopener noreferrer" className="block text-fuchsia-300 hover:underline">
                  Open Field Audit Google Form ↗
                </a>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Tab 4: Calendar, Tasks, Meet */}
      {activeTab === 'schedule' && (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
          <div className="p-4 rounded-2xl bg-black/70 border border-white/10 space-y-3">
            <div className="flex items-center justify-between">
              <span className="font-bold text-cyan-200 flex items-center gap-1.5">
                <Calendar className="w-4 h-4 text-cyan-400" /> GOOGLE CALENDAR
              </span>
              <button
                type="button"
                disabled={!authSnap.hasToken}
                onClick={() =>
                  void runAction('Fetching primary Calendar events...', async () => {
                    const list = await listCalendarEvents(6);
                    setEvents(list);
                  })
                }
                className="px-2.5 py-1 rounded bg-white/10 text-white disabled:opacity-40 cursor-pointer"
              >
                Load
              </button>
            </div>
            <button
              type="button"
              disabled={!authSnap.hasToken}
              onClick={() => {
                const start = new Date(Date.now() + 3600_000).toISOString();
                const end = new Date(Date.now() + 5400_000).toISOString();
                requireConfirm({
                  title: 'Schedule Verification Event',
                  description: 'Create a 30-minute "Nexus Symplectic & Multi-Cloud Audit" event on your primary Google Calendar?',
                  confirmLabel: 'Create Event',
                  action: async () => {
                    await runAction('Creating Google Calendar event...', async () => {
                      const ev = await createCalendarEvent({
                        summary: 'Nexus Symplectic & Multi-Cloud Audit',
                        description: buildSnapshotSummary().text.join('\n'),
                        startIso: start,
                        endIso: end,
                      });
                      setEvents((prev) => [ev, ...prev]);
                      setStatusNotice(`Scheduled "${ev.summary}".`);
                    });
                  },
                });
              }}
              className="w-full py-1.5 rounded-lg bg-cyan-500 text-slate-950 font-bold disabled:opacity-40 cursor-pointer"
            >
              Schedule Audit Window
            </button>
            <div className="space-y-1 max-h-40 overflow-y-auto">
              {events.map((ev) => (
                <div key={ev.id} className="p-2 rounded bg-slate-900/90 border border-white/10 text-[10px]">
                  <div className="text-white font-semibold">{ev.summary}</div>
                  <div className="text-slate-400">{ev.start}</div>
                </div>
              ))}
            </div>
          </div>

          <div className="p-4 rounded-2xl bg-black/70 border border-white/10 space-y-3">
            <div className="flex items-center justify-between">
              <span className="font-bold text-emerald-200 flex items-center gap-1.5">
                <CheckSquare className="w-4 h-4 text-emerald-400" /> GOOGLE TASKS
              </span>
              <button
                type="button"
                disabled={!authSnap.hasToken}
                onClick={() =>
                  void runAction('Loading Google Tasks...', async () => {
                    const res = await listDefaultTasks();
                    setTaskListId(res.listId);
                    setTasks(res.tasks);
                  })
                }
                className="px-2.5 py-1 rounded bg-white/10 text-white disabled:opacity-40 cursor-pointer"
              >
                Load
              </button>
            </div>
            <div className="flex gap-1.5">
              <input
                type="text"
                value={newTaskTitle}
                onChange={(e) => setNewTaskTitle(e.target.value)}
                className="flex-1 bg-slate-950 border border-white/15 rounded-lg px-2 py-1 text-[11px] text-white"
              />
              <button
                type="button"
                disabled={!authSnap.hasToken}
                onClick={() =>
                  requireConfirm({
                    title: 'Create Google Task',
                    description: `Add task "${newTaskTitle}" to Google Tasks?`,
                    confirmLabel: 'Add Task',
                    action: async () => {
                      await runAction('Creating Google Task...', async () => {
                        const created = await createGoogleTask(taskListId, newTaskTitle, buildSnapshotSummary().text.join(' | '));
                        setTasks((prev) => [created, ...prev]);
                      });
                    },
                  })
                }
                className="px-2.5 py-1 rounded-lg bg-emerald-500 text-slate-950 font-bold disabled:opacity-40 cursor-pointer"
              >
                Add
              </button>
            </div>
            <div className="space-y-1 max-h-36 overflow-y-auto">
              {tasks.map((task) => (
                <button
                  key={task.id}
                  type="button"
                  onClick={() =>
                    void runAction('Updating task status...', async () => {
                      const updated = await toggleGoogleTask(taskListId, task);
                      setTasks((prev) => prev.map((t) => (t.id === updated.id ? updated : t)));
                    })
                  }
                  className="w-full text-left p-2 rounded bg-slate-900/90 border border-white/10 text-[10px] flex items-center justify-between cursor-pointer"
                >
                  <span className={task.status === 'completed' ? 'line-through text-slate-500' : 'text-white'}>{task.title}</span>
                  <span className="text-emerald-300">{task.status}</span>
                </button>
              ))}
            </div>
          </div>

          <div className="p-4 rounded-2xl bg-black/70 border border-white/10 space-y-3">
            <div className="font-bold text-amber-200 flex items-center gap-1.5">
              <Video className="w-4 h-4 text-amber-400" /> GOOGLE MEET INCIDENT WAR-ROOM
            </div>
            <p className="text-[11px] text-slate-400">
              Spins up a live Google Meet space via Meet REST v2 API (`meetings.space.created`).
            </p>
            <button
              type="button"
              disabled={!authSnap.hasToken}
              onClick={() =>
                requireConfirm({
                  title: 'Create Google Meet Space',
                  description: 'Provision a new Google Meet conference space under your Google account?',
                  confirmLabel: 'Create Meet Room',
                  action: async () => {
                    await runAction('Provisioning Google Meet space...', async () => {
                      const space = await createGoogleMeetSpace();
                      setMeetSpace(space);
                      setStatusNotice(`Created Meet room ${space.meetingCode}`);
                    });
                  },
                })
              }
              className="w-full py-2 rounded-lg bg-amber-500 text-slate-950 font-bold disabled:opacity-40 cursor-pointer"
            >
              Provision Live Meet Space
            </button>
            {meetSpace && (
              <div className="p-3 rounded-xl bg-amber-500/15 border border-amber-400/40 space-y-1">
                <div className="text-amber-200 font-bold">Code: {meetSpace.meetingCode}</div>
                <a
                  href={meetSpace.meetingUri}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 text-white underline"
                >
                  Join Google Meet <ExternalLink className="w-3 h-3" />
                </a>
              </div>
            )}
          </div>
        </div>
      )}

      {/* Tab 5: Gmail */}
      {activeTab === 'gmail' && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          <div className="p-4 rounded-2xl bg-black/70 border border-white/10 space-y-3">
            <div className="flex items-center justify-between">
              <span className="font-bold text-cyan-200 flex items-center gap-1.5">
                <Mail className="w-4 h-4 text-cyan-400" /> RECENT GMAIL THREADS
              </span>
              <button
                type="button"
                disabled={!authSnap.hasToken}
                onClick={() =>
                  void runAction('Reading Gmail message headers...', async () => {
                    const msgs = await listRecentGmailMessages(6);
                    setGmailMsgs(msgs);
                  })
                }
                className="px-3 py-1 rounded-lg bg-white/10 text-white disabled:opacity-40 cursor-pointer"
              >
                Load Inbox Metadata
              </button>
            </div>
            <div className="space-y-1.5 max-h-56 overflow-y-auto">
              {gmailMsgs.map((m) => (
                <div key={m.id} className="p-2.5 rounded-xl bg-slate-900/90 border border-white/10 space-y-0.5 text-[10px]">
                  <div className="text-white font-bold truncate">{m.subject}</div>
                  <div className="text-cyan-300 truncate">{m.from}</div>
                  <div className="text-slate-400 line-clamp-2">{m.snippet}</div>
                </div>
              ))}
            </div>
          </div>

          <div className="p-4 rounded-2xl bg-black/70 border border-white/10 space-y-3">
            <div className="font-bold text-rose-200 flex items-center gap-1.5">
              <Send className="w-4 h-4 text-rose-400" /> DISPATCH GMAIL TELEMETRY BRIEFING
            </div>
            <input
              type="email"
              value={emailTo}
              onChange={(e) => setEmailTo(e.target.value)}
              placeholder="Recipient email..."
              className="w-full bg-slate-950 border border-white/15 rounded-lg px-2.5 py-1.5 text-white"
            />
            <input
              type="text"
              value={emailSubject}
              onChange={(e) => setEmailSubject(e.target.value)}
              className="w-full bg-slate-950 border border-white/15 rounded-lg px-2.5 py-1.5 text-white"
            />
            <textarea
              rows={4}
              value={emailBody || buildSnapshotSummary().text.join('\n')}
              onChange={(e) => setEmailBody(e.target.value)}
              className="w-full bg-slate-950 border border-white/15 rounded-lg px-2.5 py-1.5 text-white"
            />
            <button
              type="button"
              disabled={!authSnap.hasToken || !emailTo.trim()}
              onClick={() => {
                const body = emailBody || buildSnapshotSummary().text.join('\n');
                requireConfirm({
                  title: 'Confirm Sending Email via Gmail',
                  description: `Send email "${emailSubject}" to "${emailTo}"?\n\nPreview:\n${body.slice(0, 180)}`,
                  confirmLabel: 'Send Gmail',
                  action: async () => {
                    await runAction('Sending Gmail message...', async () => {
                      const sent = await sendGmailMessage({
                        to: emailTo.trim(),
                        subject: emailSubject,
                        bodyText: body,
                      });
                      setStatusNotice(`Sent Gmail message ID ${sent.id}.`);
                    });
                  },
                });
              }}
              className="w-full py-2 rounded-lg bg-rose-500 text-white font-bold disabled:opacity-40 cursor-pointer"
            >
              Review &amp; Send Briefing Email
            </button>
          </div>
        </div>
      )}

      {/* Explicit React Confirmation Modal for all mutating/deleting/sending Google Workspace actions */}
      {confirmation && (
        <div className="fixed inset-0 z-[70] flex items-center justify-center p-4 bg-black/80 backdrop-blur-sm">
          <div className="w-full max-w-md p-5 rounded-2xl bg-slate-900 border border-amber-400/50 shadow-2xl space-y-4">
            <div className="flex items-center gap-2 text-amber-300 font-bold text-sm">
              <ShieldAlert className="w-5 h-5" /> {confirmation.title}
            </div>
            <div className="text-slate-200 whitespace-pre-wrap leading-relaxed">
              {confirmation.description}
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setConfirmation(null)}
                className="px-4 py-1.5 rounded-lg bg-white/10 text-slate-200 hover:bg-white/20 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => {
                  const act = confirmation.action;
                  setConfirmation(null);
                  void act();
                }}
                className="px-4 py-1.5 rounded-lg bg-emerald-500 text-slate-950 font-bold hover:brightness-110 cursor-pointer"
              >
                {confirmation.confirmLabel}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
