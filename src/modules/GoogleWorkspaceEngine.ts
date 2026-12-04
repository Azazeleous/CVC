/**
 * Google Workspace & Firebase Auth Integration Engine
 * - Single Firebase App initialization using firebase-applet-config.json
 * - Strictly in-memory OAuth access token caching (cleared on sign-out via onAuthStateChanged)
 * - Real 1P Google Workspace REST & Picker integrations:
 *   People, Drive, Picker, Sheets, Docs, Slides, Forms, Calendar, Gmail, Tasks, Meet
 */

import { initializeApp, getApps, type FirebaseApp } from 'firebase/app';
import {
  getAuth,
  GoogleAuthProvider,
  onAuthStateChanged,
  signInWithPopup,
  type Auth,
  type User,
} from 'firebase/auth';
import firebaseConfig from '../../firebase-applet-config.json';

export const WORKSPACE_SCOPES = [
  'https://www.googleapis.com/auth/userinfo.profile',
  'https://www.googleapis.com/auth/userinfo.email',
  'https://www.googleapis.com/auth/drive.file',
  'https://www.googleapis.com/auth/drive.metadata.readonly',
  'https://www.googleapis.com/auth/spreadsheets',
  'https://www.googleapis.com/auth/documents',
  'https://www.googleapis.com/auth/presentations',
  'https://www.googleapis.com/auth/forms.body',
  'https://www.googleapis.com/auth/calendar.events',
  'https://www.googleapis.com/auth/gmail.readonly',
  'https://www.googleapis.com/auth/gmail.send',
  'https://www.googleapis.com/auth/tasks',
  'https://www.googleapis.com/auth/meetings.space.created',
] as const;

let firebaseApp: FirebaseApp | null = null;
let firebaseAuth: Auth | null = null;

function ensureFirebaseAuth(): Auth {
  if (!firebaseApp) {
    firebaseApp = getApps().length > 0 ? getApps()[0] : initializeApp(firebaseConfig);
  }
  if (!firebaseAuth) {
    firebaseAuth = getAuth(firebaseApp);
  }
  return firebaseAuth;
}

const provider = new GoogleAuthProvider();
for (const scope of WORKSPACE_SCOPES) {
  provider.addScope(scope);
}
provider.setCustomParameters({ prompt: 'consent select_account' });

// Strict in-memory OAuth token cache ONLY (never persisted to localStorage or sessionStorage)
let isSigningIn = false;
let cachedAccessToken: string | null = null;

export interface WorkspaceAuthSnapshot {
  user: User | null;
  hasToken: boolean;
  needsAuth: boolean;
  email: string | null;
  displayName: string | null;
  photoURL: string | null;
}

export function initWorkspaceAuth(
  onUpdate: (snap: WorkspaceAuthSnapshot) => void
): () => void {
  const auth = ensureFirebaseAuth();
  return onAuthStateChanged(auth, (user: User | null) => {
    if (user && cachedAccessToken) {
      onUpdate({
        user,
        hasToken: true,
        needsAuth: false,
        email: user.email,
        displayName: user.displayName,
        photoURL: user.photoURL,
      });
    } else if (!isSigningIn) {
      if (!user) cachedAccessToken = null;
      onUpdate({
        user,
        hasToken: false,
        needsAuth: true,
        email: user?.email ?? null,
        displayName: user?.displayName ?? null,
        photoURL: user?.photoURL ?? null,
      });
    }
  });
}

export async function signInWithGoogleWorkspace(): Promise<WorkspaceAuthSnapshot> {
  const auth = ensureFirebaseAuth();
  isSigningIn = true;
  try {
    const result = await signInWithPopup(auth, provider);
    const credential = GoogleAuthProvider.credentialFromResult(result);
    if (!credential?.accessToken) {
      throw new Error('Google sign-in did not yield an OAuth access token.');
    }
    cachedAccessToken = credential.accessToken;
    return {
      user: result.user,
      hasToken: true,
      needsAuth: false,
      email: result.user.email,
      displayName: result.user.displayName,
      photoURL: result.user.photoURL,
    };
  } finally {
    isSigningIn = false;
  }
}

export async function signOutGoogleWorkspace(): Promise<void> {
  const auth = ensureFirebaseAuth();
  cachedAccessToken = null;
  await auth.signOut();
}

export function getWorkspaceAccessToken(): string | null {
  return cachedAccessToken;
}

async function wsFetch<T = Record<string, unknown>>(
  url: string,
  init: RequestInit = {}
): Promise<T> {
  const token = cachedAccessToken;
  if (!token) {
    throw new Error('AUTH_REQUIRED: Sign in with Google to authorize Workspace access.');
  }
  const headers = new Headers(init.headers);
  headers.set('Authorization', `Bearer ${token}`);
  if (init.body && !headers.has('Content-Type') && typeof init.body === 'string') {
    headers.set('Content-Type', 'application/json');
  }
  const res = await fetch(url, { ...init, headers });
  const text = await res.text();
  let json: unknown = {};
  try {
    json = text ? JSON.parse(text) : {};
  } catch {
    json = { raw: text };
  }
  if (!res.ok) {
    const msg =
      (json as { error?: { message?: string } })?.error?.message ||
      `Google Workspace API error (${res.status})`;
    if (res.status === 401) {
      cachedAccessToken = null;
    }
    throw new Error(msg);
  }
  return json as T;
}

// ============================================================================
// People API
// ============================================================================
export interface PeopleProfileResult {
  resourceName: string;
  displayName: string;
  primaryEmail: string;
  photoUrl?: string;
}

export async function fetchGoogleProfile(): Promise<PeopleProfileResult> {
  const data = await wsFetch<{
    resourceName?: string;
    names?: Array<{ displayName?: string }>;
    emailAddresses?: Array<{ value?: string }>;
    photos?: Array<{ url?: string }>;
  }>('https://people.googleapis.com/v1/people/me?personFields=names,emailAddresses,photos');

  return {
    resourceName: data.resourceName || 'people/me',
    displayName: data.names?.[0]?.displayName || 'Workspace User',
    primaryEmail: data.emailAddresses?.[0]?.value || '',
    photoUrl: data.photos?.[0]?.url,
  };
}

// ============================================================================
// Google Drive & Picker API
// ============================================================================
export interface DriveFileSummary {
  id: string;
  name: string;
  mimeType: string;
  modifiedTime?: string;
  webViewLink?: string;
}

export async function listDriveFiles(pageSize = 15): Promise<DriveFileSummary[]> {
  const params = new URLSearchParams({
    pageSize: String(pageSize),
    fields: 'files(id,name,mimeType,modifiedTime,webViewLink)',
    orderBy: 'modifiedTime desc',
    q: 'trashed = false',
  });
  const data = await wsFetch<{ files?: DriveFileSummary[] }>(
    `https://www.googleapis.com/drive/v3/files?${params.toString()}`
  );
  return data.files || [];
}

export async function uploadJsonToDrive(
  filename: string,
  payload: unknown
): Promise<DriveFileSummary> {
  const token = cachedAccessToken;
  if (!token) throw new Error('AUTH_REQUIRED');

  const metadata = {
    name: filename,
    mimeType: 'application/json',
  };
  const boundary = 'nexus_drive_boundary_' + Date.now();
  const body =
    `--${boundary}\r\n` +
    `Content-Type: application/json; charset=UTF-8\r\n\r\n` +
    `${JSON.stringify(metadata)}\r\n` +
    `--${boundary}\r\n` +
    `Content-Type: application/json\r\n\r\n` +
    `${JSON.stringify(payload, null, 2)}\r\n` +
    `--${boundary}--`;

  const res = await fetch(
    'https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart&fields=id,name,mimeType,modifiedTime,webViewLink',
    {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${token}`,
        'Content-Type': `multipart/related; boundary=${boundary}`,
      },
      body,
    }
  );
  const data = await res.json();
  if (!res.ok) {
    throw new Error(data?.error?.message || `Drive upload failed (${res.status})`);
  }
  return data as DriveFileSummary;
}

export async function deleteDriveFile(fileId: string): Promise<void> {
  const safeId = encodeURIComponent(fileId.trim());
  await wsFetch(`https://www.googleapis.com/drive/v3/files/${safeId}`, {
    method: 'DELETE',
  });
}

let gapiLoadedPromise: Promise<void> | null = null;
function loadGooglePickerApi(): Promise<void> {
  if (typeof window === 'undefined') return Promise.reject(new Error('Browser required'));
  const w = window as unknown as {
    gapi?: { load: (name: string, opts: { callback: () => void }) => void };
    google?: { picker?: unknown };
  };
  if (w.google?.picker) return Promise.resolve();
  if (gapiLoadedPromise) return gapiLoadedPromise;

  gapiLoadedPromise = new Promise((resolve, reject) => {
    const script = document.createElement('script');
    script.src = 'https://apis.google.com/js/api.js';
    script.async = true;
    script.onload = () => {
      if (!w.gapi) {
        reject(new Error('gapi failed to load'));
        return;
      }
      w.gapi.load('picker', { callback: () => resolve() });
    };
    script.onerror = () => reject(new Error('Failed to load Google Picker script'));
    document.head.appendChild(script);
  });
  return gapiLoadedPromise;
}

export async function openGoogleDrivePicker(): Promise<DriveFileSummary | null> {
  const token = cachedAccessToken;
  if (!token) throw new Error('AUTH_REQUIRED');
  await loadGooglePickerApi();

  const w = window as unknown as {
    google: {
      picker: {
        PickerBuilder: new () => {
          addView: (v: unknown) => unknown;
          setOAuthToken: (t: string) => unknown;
          setCallback: (cb: (data: { action: string; docs?: Array<{ id: string; name: string; mimeType: string; url?: string }> }) => void) => unknown;
          setOrigin: (o: string) => unknown;
          build: () => { setVisible: (v: boolean) => void };
        };
        ViewId: { DOCS: unknown };
        Action: { PICKED: string; CANCEL: string };
      };
    };
  };

  const ancestors = window.location.ancestorOrigins;
  const pickerOrigin =
    ancestors && ancestors.length > 0 ? ancestors[ancestors.length - 1] : window.location.origin;

  return new Promise((resolve) => {
    const builder = new w.google.picker.PickerBuilder() as {
      addView: (v: unknown) => typeof builder;
      setOAuthToken: (t: string) => typeof builder;
      setCallback: (
        cb: (data: { action: string; docs?: Array<{ id: string; name: string; mimeType: string; url?: string }> }) => void
      ) => typeof builder;
      setOrigin: (o: string) => typeof builder;
      build: () => { setVisible: (v: boolean) => void };
    };
    const picker = builder
      .addView(w.google.picker.ViewId.DOCS)
      .setOAuthToken(token)
      .setOrigin(pickerOrigin)
      .setCallback((data) => {
        if (data.action === w.google.picker.Action.PICKED && data.docs?.[0]) {
          const d = data.docs[0];
          resolve({
            id: d.id,
            name: d.name,
            mimeType: d.mimeType,
            webViewLink: d.url,
          });
        } else if (data.action === w.google.picker.Action.CANCEL) {
          resolve(null);
        }
      })
      .build();
    picker.setVisible(true);
  });
}

// ============================================================================
// Google Sheets API
// ============================================================================
export async function exportRowsToGoogleSheet(
  title: string,
  headers: string[],
  rows: Array<Array<string | number>>
): Promise<{ spreadsheetId: string; spreadsheetUrl: string; sheetTitle: string }> {
  const created = await wsFetch<{
    spreadsheetId: string;
    spreadsheetUrl: string;
    sheets?: Array<{ properties?: { title?: string } }>;
  }>('https://sheets.googleapis.com/v4/spreadsheets', {
    method: 'POST',
    body: JSON.stringify({
      properties: { title },
    }),
  });

  // Never hardcode "Sheet1": inspect returned metadata for actual sheet tab name
  const sheetTitle = created.sheets?.[0]?.properties?.title || 'AuditTelemetry';
  const range = `${sheetTitle}!A1`;

  await wsFetch(
    `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(created.spreadsheetId)}/values/${encodeURIComponent(range)}?valueInputOption=USER_ENTERED`,
    {
      method: 'PUT',
      body: JSON.stringify({
        range,
        majorDimension: 'ROWS',
        values: [headers, ...rows],
      }),
    }
  );

  return {
    spreadsheetId: created.spreadsheetId,
    spreadsheetUrl: created.spreadsheetUrl,
    sheetTitle,
  };
}

export async function readSpreadsheetPreview(spreadsheetId: string): Promise<{
  title: string;
  sheetTitle: string;
  values: string[][];
}> {
  const safeId = encodeURIComponent(spreadsheetId.trim());
  const meta = await wsFetch<{
    properties?: { title?: string };
    sheets?: Array<{ properties?: { title?: string } }>;
  }>(`https://sheets.googleapis.com/v4/spreadsheets/${safeId}`);

  const sheetTitle = meta.sheets?.[0]?.properties?.title || 'Sheet1';
  const range = `${sheetTitle}!A1:H15`;
  const valResp = await wsFetch<{ values?: string[][] }>(
    `https://sheets.googleapis.com/v4/spreadsheets/${safeId}/values/${encodeURIComponent(range)}`
  );

  return {
    title: meta.properties?.title || 'Spreadsheet',
    sheetTitle,
    values: valResp.values || [],
  };
}

// ============================================================================
// Google Docs API
// ============================================================================
export async function createProvenanceGoogleDoc(
  title: string,
  reportText: string
): Promise<{ documentId: string; url: string }> {
  const created = await wsFetch<{ documentId: string; title: string }>(
    'https://docs.googleapis.com/v1/documents',
    {
      method: 'POST',
      body: JSON.stringify({ title }),
    }
  );

  await wsFetch(
    `https://docs.googleapis.com/v1/documents/${encodeURIComponent(created.documentId)}:batchUpdate`,
    {
      method: 'POST',
      body: JSON.stringify({
        requests: [
          {
            insertText: {
              location: { index: 1 },
              text: reportText,
            },
          },
        ],
      }),
    }
  );

  return {
    documentId: created.documentId,
    url: `https://docs.google.com/document/d/${created.documentId}/edit`,
  };
}

// ============================================================================
// Google Slides API
// ============================================================================
export async function createExecutiveSlidesDeck(
  title: string,
  summaryLines: string[]
): Promise<{ presentationId: string; url: string }> {
  const created = await wsFetch<{
    presentationId: string;
    slides?: Array<{ objectId: string }>;
  }>('https://slides.googleapis.com/v1/presentations', {
    method: 'POST',
    body: JSON.stringify({ title }),
  });

  const slideId = created.slides?.[0]?.objectId;
  if (slideId) {
    const boxId = `nexus_box_${Date.now()}`;
    await wsFetch(
      `https://slides.googleapis.com/v1/presentations/${encodeURIComponent(created.presentationId)}:batchUpdate`,
      {
        method: 'POST',
        body: JSON.stringify({
          requests: [
            {
              createShape: {
                objectId: boxId,
                shapeType: 'TEXT_BOX',
                elementProperties: {
                  pageObjectId: slideId,
                  size: {
                    width: { magnitude: 620, unit: 'PT' },
                    height: { magnitude: 300, unit: 'PT' },
                  },
                  transform: {
                    scaleX: 1,
                    scaleY: 1,
                    translateX: 45,
                    translateY: 60,
                    unit: 'PT',
                  },
                },
              },
            },
            {
              insertText: {
                objectId: boxId,
                insertionIndex: 0,
                text: `${title}\n\n${summaryLines.join('\n')}`,
              },
            },
          ],
        }),
      }
    );
  }

  return {
    presentationId: created.presentationId,
    url: `https://docs.google.com/presentation/d/${created.presentationId}/edit`,
  };
}

// ============================================================================
// Google Forms API
// ============================================================================
export async function createFieldOpsAuditForm(
  title: string
): Promise<{ formId: string; responderUri: string }> {
  const created = await wsFetch<{ formId: string; responderUri: string }>(
    'https://forms.googleapis.com/v1/forms',
    {
      method: 'POST',
      body: JSON.stringify({
        info: {
          title,
          documentTitle: title,
        },
      }),
    }
  );

  await wsFetch(
    `https://forms.googleapis.com/v1/forms/${encodeURIComponent(created.formId)}:batchUpdate`,
    {
      method: 'POST',
      body: JSON.stringify({
        requests: [
          {
            createItem: {
              item: {
                title: 'Field Corridor & Multi-Cloud Gateway Region Verified',
                questionItem: {
                  question: {
                    required: true,
                    textQuestion: { paragraph: false },
                  },
                },
              },
              location: { index: 0 },
            },
          },
          {
            createItem: {
              item: {
                title: 'Symplectic / Reed-Solomon Parity Audit Status',
                questionItem: {
                  question: {
                    required: true,
                    choiceQuestion: {
                      type: 'RADIO',
                      options: [
                        { value: 'NOMINAL_VERIFIED' },
                        { value: 'DRIFT_WARNING_MITIGATED' },
                        { value: 'EXPONENTIAL_ANOMALY_ESCALATED' },
                      ],
                    },
                  },
                },
              },
              location: { index: 1 },
            },
          },
        ],
      }),
    }
  );

  return {
    formId: created.formId,
    responderUri: created.responderUri,
  };
}

// ============================================================================
// Google Calendar API
// ============================================================================
export interface CalendarEventSummary {
  id: string;
  summary: string;
  start: string;
  htmlLink?: string;
}

export async function listCalendarEvents(maxResults = 8): Promise<CalendarEventSummary[]> {
  const params = new URLSearchParams({
    maxResults: String(maxResults),
    singleEvents: 'true',
    orderBy: 'startTime',
    timeMin: new Date().toISOString(),
  });
  const data = await wsFetch<{
    items?: Array<{
      id: string;
      summary?: string;
      htmlLink?: string;
      start?: { dateTime?: string; date?: string };
    }>;
  }>(`https://www.googleapis.com/calendar/v3/calendars/primary/events?${params.toString()}`);

  return (data.items || []).map((ev) => ({
    id: ev.id,
    summary: ev.summary || '(Untitled Event)',
    start: ev.start?.dateTime || ev.start?.date || '',
    htmlLink: ev.htmlLink,
  }));
}

export async function createCalendarEvent(params: {
  summary: string;
  description: string;
  startIso: string;
  endIso: string;
}): Promise<CalendarEventSummary> {
  const data = await wsFetch<{
    id: string;
    summary?: string;
    htmlLink?: string;
    start?: { dateTime?: string };
  }>('https://www.googleapis.com/calendar/v3/calendars/primary/events', {
    method: 'POST',
    body: JSON.stringify({
      summary: params.summary,
      description: params.description,
      start: { dateTime: params.startIso },
      end: { dateTime: params.endIso },
    }),
  });
  return {
    id: data.id,
    summary: data.summary || params.summary,
    start: data.start?.dateTime || params.startIso,
    htmlLink: data.htmlLink,
  };
}

// ============================================================================
// Gmail API
// ============================================================================
export interface GmailMessageSummary {
  id: string;
  subject: string;
  from: string;
  snippet: string;
}

export async function listRecentGmailMessages(maxResults = 6): Promise<GmailMessageSummary[]> {
  const list = await wsFetch<{ messages?: Array<{ id: string }> }>(
    `https://gmail.googleapis.com/gmail/v1/users/me/messages?maxResults=${maxResults}`
  );
  const ids = list.messages || [];
  const results: GmailMessageSummary[] = [];

  for (const item of ids.slice(0, maxResults)) {
    const msg = await wsFetch<{
      id: string;
      snippet?: string;
      payload?: { headers?: Array<{ name: string; value: string }> };
    }>(
      `https://gmail.googleapis.com/gmail/v1/users/me/messages/${encodeURIComponent(item.id)}?format=metadata&metadataHeaders=Subject&metadataHeaders=From`
    );
    const hdrs = msg.payload?.headers || [];
    const subject = hdrs.find((h) => h.name.toLowerCase() === 'subject')?.value || '(No Subject)';
    const from = hdrs.find((h) => h.name.toLowerCase() === 'from')?.value || 'Unknown';
    results.push({
      id: msg.id,
      subject,
      from,
      snippet: msg.snippet || '',
    });
  }
  return results;
}

export async function sendGmailMessage(params: {
  to: string;
  subject: string;
  bodyText: string;
}): Promise<{ id: string; threadId: string }> {
  const rfc2822 = [
    `To: ${params.to}`,
    `Subject: ${params.subject}`,
    'MIME-Version: 1.0',
    'Content-Type: text/plain; charset="UTF-8"',
    '',
    params.bodyText,
  ].join('\r\n');

  const bytes = new TextEncoder().encode(rfc2822);
  let bin = '';
  for (let i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]);
  const raw = btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');

  return wsFetch<{ id: string; threadId: string }>(
    'https://gmail.googleapis.com/gmail/v1/users/me/messages/send',
    {
      method: 'POST',
      body: JSON.stringify({ raw }),
    }
  );
}

// ============================================================================
// Google Tasks API
// ============================================================================
export interface TaskSummary {
  id: string;
  title: string;
  status: 'needsAction' | 'completed';
  notes?: string;
}

export async function listDefaultTasks(): Promise<{ listId: string; tasks: TaskSummary[] }> {
  const lists = await wsFetch<{ items?: Array<{ id: string; title: string }> }>(
    'https://tasks.googleapis.com/tasks/v1/users/@me/lists'
  );
  const listId = lists.items?.[0]?.id || '@default';
  const taskResp = await wsFetch<{ items?: TaskSummary[] }>(
    `https://tasks.googleapis.com/tasks/v1/lists/${encodeURIComponent(listId)}/tasks?maxResults=12`
  );
  return {
    listId,
    tasks: taskResp.items || [],
  };
}

export async function createGoogleTask(
  listId: string,
  title: string,
  notes: string
): Promise<TaskSummary> {
  return wsFetch<TaskSummary>(
    `https://tasks.googleapis.com/tasks/v1/lists/${encodeURIComponent(listId)}/tasks`,
    {
      method: 'POST',
      body: JSON.stringify({ title, notes }),
    }
  );
}

export async function toggleGoogleTask(
  listId: string,
  task: TaskSummary
): Promise<TaskSummary> {
  const nextStatus = task.status === 'completed' ? 'needsAction' : 'completed';
  return wsFetch<TaskSummary>(
    `https://tasks.googleapis.com/tasks/v1/lists/${encodeURIComponent(listId)}/tasks/${encodeURIComponent(task.id)}`,
    {
      method: 'PATCH',
      body: JSON.stringify({ status: nextStatus }),
    }
  );
}

// ============================================================================
// Google Meet API
// ============================================================================
export async function createGoogleMeetSpace(): Promise<{
  name: string;
  meetingUri: string;
  meetingCode: string;
}> {
  return wsFetch<{ name: string; meetingUri: string; meetingCode: string }>(
    'https://meet.googleapis.com/v2/spaces',
    {
      method: 'POST',
      body: JSON.stringify({}),
    }
  );
}
