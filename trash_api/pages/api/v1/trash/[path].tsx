import type { NextApiRequest, NextApiResponse } from 'next';
import Cors from 'cors';
import { verifyJWT } from '@/utils/verifyJwt';

const allowedOrigins = process.env.API_DOMAINS ? process.env.API_DOMAINS.split(',') : [];

const cors = Cors({
    methods: ['POST', 'OPTIONS', 'GET', 'PUT'],
    origin: (origin, callback) => {
        if ((origin && allowedOrigins.includes(origin)) || origin === undefined) {
            callback(null, true);
        } else {
            callback(new Error('Not allowed by CORS'));
        }
    },
    preflightContinue: false,
    optionsSuccessStatus: 204,

});

function runMiddleware(req: NextApiRequest, res: NextApiResponse, fn: (req: NextApiRequest, res: NextApiResponse, callback: (result: unknown) => void) => void) {
    return new Promise((resolve, reject) => {
        fn(req, res, (result: unknown) => {
            if (result instanceof Error) return reject(result);
            return resolve(result);
        });
    });
}

export const config = {
    api: {
        bodyParser: {
            sizeLimit: '3mb',
        },
    },
};

const allowedMethodsByPath: Record<string, string[]> = {
    "rutas": ['GET'],
    "subscripciones": ['POST'],
    "notifications": ['POST'],
    "quejas": ['GET', 'POST', 'PUT'],
    "consultas": ['GET', 'POST'],
};

export default async function handler(req: NextApiRequest, res: NextApiResponse) {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('X-Frame-Options', 'DENY');
    res.setHeader('Strict-Transport-Security', 'max-age=63072000; includeSubDomains; preload');
    const { path } = req.query;

    try {

        await runMiddleware(req, res, cors);

        if (req.method === 'OPTIONS') {
            return res.status(200).end();
        }

        const allowedMethods = allowedMethodsByPath[path as string];
        if (!allowedMethods) {
            return res.status(404).json({ success: false, error: 'Ruta no configurada' });
        }
        if (!req.method || !allowedMethods.includes(req.method)) {
            return res.status(405).json({ success: false, error: `Metodo ${req.method} no permitido para ${path}` });
        }

        // const authHeader = req.headers['authorization'];
        // if (!authHeader || !authHeader.startsWith('Bearer ')) {
        //     return res.status(401).json({ success: false, error: 'Token JWT no agregado o formato incorrecto' });
        // }

        // const jwtResult = verifyJWT(req);
        // if (!jwtResult.valid) {
        //     return res.status(403).json({ success: false, error: 'Token JWT invalido o expirado ' });
        // }

        const clienteId = 'MPZWEB';
        const empresaNombre = 'MPZ';

        const clientesAutorizados = JSON.parse(process.env.API_ODOO_USERNAMES || '[]');
        const empresasAutorizadas = process.env.API_EMPRESA_ATH?.split(',') || [];
        if (
            !clientesAutorizados.some((c: any) => c.alias === clienteId) &&
            !empresasAutorizadas.includes(empresaNombre)
        ) {
            return res.status(403).json({
                success: false,
                error: 'Cliente no autorizado para acceder a este recurso',
            });
        }

        const method = String(path);
        const utilModule = await import(`@/lib/trash/${method}`);
        return utilModule.default(req, res, clientesAutorizados.filter((c: any) => c.alias === clienteId)[0]);
    } catch (error) {
        return res.status(404).json({
            success: false,
            error: 'Ruta o metodo no encontrado',
        });
    }
}
