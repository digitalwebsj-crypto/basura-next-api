import type { NextApiRequest, NextApiResponse } from 'next';
import getSessionId from '@/utils/sessionManager';

export const config = {
    api: {
        bodyParser: {
            sizeLimit: '1mb',
        },
    },
};

function getFirstParam(value: string | string[] | undefined): string | undefined {
    if (!value) return undefined;
    return Array.isArray(value) ? value[0] : value;
}

function normalizeBody(body: unknown): Record<string, unknown> {
    if (!body || typeof body !== 'object' || Array.isArray(body)) {
        return {};
    }

    const parsed = body as Record<string, unknown>;
    const params = parsed.params;
    if (params && typeof params === 'object' && !Array.isArray(params)) {
        return params as Record<string, unknown>;
    }

    return parsed;
}

function removeKeys(source: Record<string, unknown>, keys: string[]) {
    const clone = { ...source };
    keys.forEach((key) => {
        delete clone[key];
    });
    return clone;
}

function resolveTarget(req: NextApiRequest, payload: Record<string, unknown>) {
    const complaintIdFromQuery = getFirstParam(req.query.complaint_id as string | string[] | undefined)
        || getFirstParam(req.query.id as string | string[] | undefined);
    const complaintIdFromBody = typeof payload.complaint_id === 'string' || typeof payload.complaint_id === 'number'
        ? String(payload.complaint_id)
        : (typeof payload.id === 'string' || typeof payload.id === 'number' ? String(payload.id) : undefined);

    const complaintId = complaintIdFromQuery || complaintIdFromBody;

    if (req.method === 'POST') {
        const action = typeof payload.action === 'string' ? payload.action.toLowerCase() : '';
        if (action === 'search') {
            return {
                path: '/api/v1/trash/complaints/search',
                params: removeKeys(payload, ['action']),
            };
        }

        return {
            path: '/api/v1/trash/complaints',
            params: payload,
        };
    }

    if (req.method === 'GET') {
        const idNumber = getFirstParam(req.query.cedula as string | string[] | undefined)
            || getFirstParam(req.query.id_number as string | string[] | undefined);

        if (idNumber) {
            return {
                path: `/api/v1/trash/complaints/by-id-number/${encodeURIComponent(idNumber)}`,
                params: {},
            };
        }

        if (!complaintId) {
            throw new Error('Para GET en quejas debe enviar complaint_id/id o cedula/id_number');
        }

        return {
            path: `/api/v1/trash/complaints/${encodeURIComponent(complaintId)}`,
            params: {},
        };
    }

    if (req.method === 'PUT') {
        if (!complaintId) {
            throw new Error('Para PUT en quejas debe enviar complaint_id o id');
        }

        return {
            path: `/api/v1/trash/complaints/${encodeURIComponent(complaintId)}`,
            params: removeKeys(payload, ['complaint_id', 'id']),
        };
    }

    throw new Error(`Metodo ${req.method} no soportado en quejas`);
}

export default async function handler(req: NextApiRequest, res: NextApiResponse, user: any) {
    try {
        const { API_ODOO_REQUEST } = process.env;
        if (!API_ODOO_REQUEST) {
            throw new Error('No se ha configurado la URL de Odoo');
        }

        const sessionId = await getSessionId(user, true);
        if (!sessionId) {
            return res.status(401).json({
                success: false,
                error: 'Permiso denegado, sesion invalida',
            });
        }

        const payload = normalizeBody(req.body);
        const target = resolveTarget(req, payload);

        const response = await fetch(`${API_ODOO_REQUEST}${target.path}`, {
            method: req.method,
            headers: {
                'Content-Type': 'application/json',
                Cookie: `session_id=${sessionId}`,
            },
            body: req.method === 'GET'
                ? undefined
                : JSON.stringify({ jsonrpc: '2.0', params: target.params }),
        });

        const contentType = response.headers.get('content-type') || '';

        if (!contentType.includes('application/json')) {
            const text = await response.text();
            return res.status(response.status).json({
                success: response.ok,
                error: response.ok ? undefined : text,
                data: response.ok ? text : undefined,
            });
        }

        const json = await response.json();
        return res.status(response.status).json(json?.result ?? json);
    } catch (error) {
        return res.status(500).json({
            success: false,
            error: typeof error === 'object' && error !== null && 'message' in error
                ? (error as { message?: string }).message
                : 'Error interno del servidor',
        });
    }
}
