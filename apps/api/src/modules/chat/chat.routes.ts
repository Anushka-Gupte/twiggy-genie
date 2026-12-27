import { Router } from 'express';
import type { AuthenticatedRequest } from '../../middleware/auth.js';
import { AppError } from '../../middleware/error-handler.js';
import type { ChatHistoryService } from './chat.service.js';

export function createChatRouter(chatHistoryService: ChatHistoryService): Router {
  const router = Router();

  router.get('/chat/sessions', async (req: AuthenticatedRequest, res, next) => {
    try {
      if (!req.auth) throw new AppError(401, 'UNAUTHENTICATED', 'Authentication required.');
      const sessions = await chatHistoryService.listSessions(req.auth.id);
      res.status(200).json({ sessions });
    } catch (err) {
      next(err);
    }
  });

  router.post('/chat/sessions', async (req: AuthenticatedRequest, res, next) => {
    try {
      if (!req.auth) throw new AppError(401, 'UNAUTHENTICATED', 'Authentication required.');
      const session = await chatHistoryService.createSession(req.auth.id, req.body);
      res.status(201).json({ session });
    } catch (err) {
      next(err);
    }
  });

  router.get('/chat/sessions/:id', async (req: AuthenticatedRequest, res, next) => {
    try {
      if (!req.auth) throw new AppError(401, 'UNAUTHENTICATED', 'Authentication required.');
      const session = await chatHistoryService.getSession(req.auth.id, String(req.params.id));
      res.status(200).json({ session });
    } catch (err) {
      next(err);
    }
  });

  router.put('/chat/sessions/:id/messages', async (req: AuthenticatedRequest, res, next) => {
    try {
      if (!req.auth) throw new AppError(401, 'UNAUTHENTICATED', 'Authentication required.');
      const session = await chatHistoryService.syncSessionMessages(
        req.auth.id,
        String(req.params.id),
        req.body,
      );
      res.status(200).json({ session });
    } catch (err) {
      next(err);
    }
  });

  router.patch('/chat/sessions/:id', async (req: AuthenticatedRequest, res, next) => {
    try {
      if (!req.auth) throw new AppError(401, 'UNAUTHENTICATED', 'Authentication required.');
      const title = typeof req.body?.title === 'string' ? req.body.title : '';
      const session = await chatHistoryService.renameSession(
        req.auth.id,
        String(req.params.id),
        title,
      );
      res.status(200).json({ session });
    } catch (err) {
      next(err);
    }
  });

  router.delete('/chat/sessions/:id', async (req: AuthenticatedRequest, res, next) => {
    try {
      if (!req.auth) throw new AppError(401, 'UNAUTHENTICATED', 'Authentication required.');
      const result = await chatHistoryService.deleteSession(req.auth.id, String(req.params.id));
      res.status(200).json(result);
    } catch (err) {
      next(err);
    }
  });

  return router;
}
