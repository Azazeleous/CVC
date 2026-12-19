/**
 * Secure API Request Pattern with Runtime Auth Tokens & Metadata-Injection Headers
 * Supports microservice command parsing and asynchronous workflow management.
 */

export type GatewayRegionHeader =
  | 'gcp-us-east5'
  | 'aws-us-west-2'
  | 'eu-sovereign-central'
  | 'edge-field-mesh';

export interface SecureApiRequestOptions {
  endpoint: string;
  method?: 'GET' | 'POST' | 'PUT' | 'DELETE';
  payload?: any;
  commandName?: string;
  workflowId?: string;
  cloudRegion?: GatewayRegionHeader;
  idempotencyKey?: string;
}

export interface SecureApiResponse {
  success: boolean;
  statusCode: number;
  data?: any;
  error?: string;
  workflowMetadata?: {
    workflowId: string;
    command: string;
    cloudRegion: GatewayRegionHeader;
    idempotencyKey: string;
    executedAt: string;
    tokenAuthenticated: boolean;
  };
}

function createSessionCorrelationToken(): string {
  if (typeof globalThis.crypto?.getRandomValues === 'function') {
    const bytes = new Uint8Array(16);
    globalThis.crypto.getRandomValues(bytes);
    return `sess-${Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('')}`;
  }
  return `sess-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 12)}`;
}

export class SecureApiPatternClient {
  private runtimeToken: string = createSessionCorrelationToken();
  private activeRegion: GatewayRegionHeader = 'gcp-us-east5';

  public setRuntimeToken(token: string) {
    this.runtimeToken = token;
  }

  public setActiveRegion(region: GatewayRegionHeader) {
    this.activeRegion = region;
  }

  public getActiveRegion(): GatewayRegionHeader {
    return this.activeRegion;
  }

  public async executeSecureRequest(options: SecureApiRequestOptions): Promise<SecureApiResponse> {
    const workflowId = options.workflowId || `wf-${Math.random().toString(36).substring(2, 9)}`;
    const command = options.commandName || 'EXECUTE_PIPELINE';
    const cloudRegion = options.cloudRegion || this.activeRegion;
    const idempotencyKey = options.idempotencyKey || `idem-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;

    // Metadata-injection headers for multi-cloud gateway microservices
    const headers: Record<string, string> = {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${this.runtimeToken}`,
      'X-Nexus-Workflow-Id': workflowId,
      'X-Microservice-Command': command,
      'X-Cloud-Region': cloudRegion,
      'X-Idempotency-Key': idempotencyKey,
      'X-Client-Timestamp': new Date().toISOString(),
    };

    try {
      const response = await fetch(options.endpoint, {
        method: options.method || 'POST',
        headers,
        body: options.payload ? JSON.stringify(options.payload) : undefined,
      });

      const data = await response.json().catch(() => ({}));

      return {
        success: response.ok,
        statusCode: response.status,
        data,
        error: !response.ok ? data?.error || `HTTP ${response.status}` : undefined,
        workflowMetadata: {
          workflowId,
          command,
          cloudRegion,
          idempotencyKey,
          executedAt: new Date().toISOString(),
          tokenAuthenticated: true,
        },
      };
    } catch (err: any) {
      return {
        success: false,
        statusCode: 500,
        error: err.message || 'Network dispatch failure',
        workflowMetadata: {
          workflowId,
          command,
          cloudRegion,
          idempotencyKey,
          executedAt: new Date().toISOString(),
          tokenAuthenticated: true,
        },
      };
    }
  }
}

export const secureApiClient = new SecureApiPatternClient();
