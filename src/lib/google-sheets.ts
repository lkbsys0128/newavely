import { createSign } from "node:crypto";
import { roleLabBlocksExternalEffects } from "./role-lab-config";

const tokenUrl = "https://oauth2.googleapis.com/token";
const sheetsScope = "https://www.googleapis.com/auth/spreadsheets";

export type SheetSyncResult = {
  spreadsheetId: string;
  sheetName: string;
  spreadsheetUrl: string;
  updatedRows: number;
  updatedColumns: number;
};

export type SheetReadResult = {
  spreadsheetId: string;
  sheetName: string;
  spreadsheetUrl: string;
  values: string[][];
  scannedSheetNames: string[];
};

export type GoogleSheetCell = { text: string; links: string[] };

// Read a specific tab by its stable gid, including hyperlink targets hidden by labels.
export async function readGoogleSheetTabCells(spreadsheetId: string, sheetId: number | string, lastColumn: "E" | "F" = "E") {
  const accessToken = await getGoogleAccessToken(`${sheetsScope}.readonly`);
  const metadata = await callSheetsApi(`${spreadsheetId}?fields=sheets.properties`, accessToken) as {
    sheets?: Array<{ properties: { sheetId: number; title: string; gridProperties?: { rowCount: number; columnCount: number } } }>;
  };
  const selected = metadata.sheets?.find(({properties}) => typeof sheetId === "number"
    ? properties.sheetId === sheetId : properties.title.trim() === sheetId)?.properties;
  if (!selected) throw new Error("광고 원본 탭을 찾을 수 없습니다.");
  const rowCount = Math.min(selected.gridProperties?.rowCount ?? 500, 500);
  const range = `'${selected.title.replace(/'/g, "''")}'!A1:${lastColumn}${rowCount}`;
  const query = new URLSearchParams({ ranges: range, includeGridData: "true", fields: "sheets(data(rowData(values(formattedValue,hyperlink,textFormatRuns))))" });
  const data = await callSheetsApi(`${spreadsheetId}?${query}`, accessToken) as {
    sheets?: Array<{ data?: Array<{ rowData?: Array<{ values?: Array<{ formattedValue?: string; hyperlink?: string; textFormatRuns?: Array<{ format?: { link?: { uri?: string } } }> }> }> }> }>;
  };
  const cells: GoogleSheetCell[][] = (data.sheets?.[0]?.data?.[0]?.rowData ?? []).map(row => (row.values ?? []).map(cell => ({
    text: cell.formattedValue ?? "",
    links: [...new Set([cell.hyperlink, ...(cell.textFormatRuns ?? []).map(run => run.format?.link?.uri)].filter((link): link is string => Boolean(link)))],
  })));
  return { sheetId: selected.sheetId, sheetName: selected.title, cells };
}

function base64UrlEncode(value: string | Buffer) {
  return Buffer.from(value).toString("base64").replace(/=/g, "").replace(/\+/g, "-").replace(/\//g, "_");
}

function getRequiredEnv(name: string) {
  const value = process.env[name]?.trim();
  if (!value) throw new Error(`${name} 환경 변수가 필요합니다.`);
  return value;
}

function getPrivateKey() {
  return getRequiredEnv("GOOGLE_PRIVATE_KEY").replace(/^"|"$/g, "").replace(/\\n/g, "\n");
}

export function worshipMetadataToken(source: "docs" | "drive") {
  const scope = source === "docs" ? "documents.readonly" : "drive.metadata.readonly";
  return getGoogleAccessToken("https://www.googleapis.com/auth/" + scope);
}

async function getGoogleAccessToken(scope = sheetsScope) {
  if (roleLabBlocksExternalEffects(process.env)) throw new Error("role_lab_external_disabled");
  const email = getRequiredEnv("GOOGLE_SERVICE_ACCOUNT_EMAIL");
  const privateKey = getPrivateKey();
  const now = Math.floor(Date.now() / 1000);
  const header = base64UrlEncode(JSON.stringify({ alg: "RS256", typ: "JWT" }));
  const claim = base64UrlEncode(
    JSON.stringify({
      iss: email,
      scope,
      aud: tokenUrl,
      exp: now + 3600,
      iat: now,
    }),
  );
  const unsignedToken = `${header}.${claim}`;
  const signature = createSign("RSA-SHA256").update(unsignedToken).sign(privateKey);
  const assertion = `${unsignedToken}.${base64UrlEncode(signature)}`;

  const response = await fetch(tokenUrl, {
    signal: AbortSignal.timeout(15000),
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer",
      assertion,
    }),
  });

  const payload = (await response.json()) as { access_token?: string; error_description?: string; error?: string };
  if (!response.ok || !payload.access_token) {
    throw new Error(payload.error_description ?? payload.error ?? "Google access token 발급에 실패했습니다.");
  }

  return payload.access_token;
}

async function callSheetsApi(path: string, accessToken: string, init: RequestInit = {}) {
  const response = await fetch(`https://sheets.googleapis.com/v4/spreadsheets/${path}`, {
    signal: AbortSignal.timeout(15000),
    ...init,
    headers: {
      Authorization: `Bearer ${accessToken}`,
      "Content-Type": "application/json",
      ...init.headers,
    },
  });

  if (!response.ok) {
    const body = await response.text();
    throw new Error(`Google Sheets API 오류: ${response.status} ${body}`);
  }

  if (response.status === 204) return null;
  return response.json();
}

async function getSheetNames(spreadsheetId: string, accessToken: string) {
  const metadata = (await callSheetsApi(`${spreadsheetId}?fields=sheets.properties.title`, accessToken)) as {
    sheets?: Array<{ properties?: { title?: string } }>;
  };
  const sheetNames = metadata.sheets?.map((sheet) => sheet.properties?.title?.trim()).filter((title): title is string => Boolean(title)) ?? [];
  if (sheetNames.length === 0) throw new Error("Google Sheet 탭 이름을 찾을 수 없습니다.");
  return sheetNames;
}

async function readSheetRange(spreadsheetId: string, sheetName: string, accessToken: string) {
  const encodedRange = encodeURIComponent(`${sheetName}!A:ZZ`);
  const result = (await callSheetsApi(`${spreadsheetId}/values/${encodedRange}`, accessToken)) as { values?: string[][] };
  return result.values ?? [];
}

export async function readGoogleSheetValues({
  spreadsheetId,
  sheetName,
}: {
  spreadsheetId: string;
  sheetName?: string;
}): Promise<SheetReadResult> {
  const accessToken = await getGoogleAccessToken();
  if (sheetName?.trim()) {
    const resolvedSheetName = sheetName.trim();
    return {
      spreadsheetId,
      sheetName: resolvedSheetName,
      spreadsheetUrl: `https://docs.google.com/spreadsheets/d/${spreadsheetId}/edit`,
      values: await readSheetRange(spreadsheetId, resolvedSheetName, accessToken),
      scannedSheetNames: [resolvedSheetName],
    };
  }

  const sheetNames = await getSheetNames(spreadsheetId, accessToken);
  const scannedSheets: Array<{ name: string; values: string[][] }> = [];
  for (const candidateSheetName of sheetNames) {
    const values = await readSheetRange(spreadsheetId, candidateSheetName, accessToken);
    scannedSheets.push({ name: candidateSheetName, values });
    if (values.length > 1) {
      return {
        spreadsheetId,
        sheetName: candidateSheetName,
        spreadsheetUrl: `https://docs.google.com/spreadsheets/d/${spreadsheetId}/edit`,
        values,
        scannedSheetNames: scannedSheets.map((sheet) => sheet.name),
      };
    }
  }

  const fallbackSheet = scannedSheets[0] ?? { name: sheetNames[0], values: [] };

  return {
    spreadsheetId,
    sheetName: fallbackSheet.name,
    spreadsheetUrl: `https://docs.google.com/spreadsheets/d/${spreadsheetId}/edit`,
    values: fallbackSheet.values,
    scannedSheetNames: scannedSheets.map((sheet) => sheet.name),
  };
}

export async function replaceGoogleSheetValues(rows: string[][]): Promise<SheetSyncResult> {
  if (rows.length === 0) throw new Error("내보낼 교적부 행이 없습니다.");

  const spreadsheetId = getRequiredEnv("GOOGLE_SHEET_ID");
  const sheetName = process.env.GOOGLE_SHEET_NAME?.trim() || "Members";
  const accessToken = await getGoogleAccessToken();
  const encodedClearRange = encodeURIComponent(`${sheetName}!A:ZZ`);
  const encodedUpdateRange = encodeURIComponent(`${sheetName}!A1`);

  await callSheetsApi(`${spreadsheetId}/values/${encodedClearRange}:clear`, accessToken, {
    method: "POST",
    body: JSON.stringify({}),
  });

  const result = (await callSheetsApi(`${spreadsheetId}/values/${encodedUpdateRange}?valueInputOption=RAW`, accessToken, {
    method: "PUT",
    body: JSON.stringify({ values: rows }),
  })) as { updatedRows?: number; updatedColumns?: number };

  return {
    spreadsheetId,
    sheetName,
    spreadsheetUrl: `https://docs.google.com/spreadsheets/d/${spreadsheetId}/edit`,
    updatedRows: result.updatedRows ?? rows.length,
    updatedColumns: result.updatedColumns ?? rows[0]?.length ?? 0,
  };
}
