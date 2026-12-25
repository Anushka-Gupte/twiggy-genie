import { SignJWT, jwtVerify } from 'jose';

export interface AuthTokenPayload {
  sub: string;
  email: string;
  isEvalUser: boolean;
}

function getSecretKey(secret: string): Uint8Array {
  return new TextEncoder().encode(secret);
}

export async function signAuthToken(
  payload: AuthTokenPayload,
  secret: string,
  expiresIn: string = '7d',
): Promise<string> {
  return new SignJWT({
    email: payload.email,
    isEvalUser: payload.isEvalUser,
  })
    .setProtectedHeader({ alg: 'HS256' })
    .setSubject(payload.sub)
    .setIssuedAt()
    .setExpirationTime(expiresIn)
    .sign(getSecretKey(secret));
}

export async function verifyAuthToken(
  token: string,
  secret: string,
): Promise<AuthTokenPayload> {
  const { payload } = await jwtVerify(token, getSecretKey(secret), {
    algorithms: ['HS256'],
  });

  if (typeof payload.sub !== 'string' || typeof payload.email !== 'string') {
    throw new Error('Invalid token claims');
  }

  return {
    sub: payload.sub,
    email: payload.email,
    isEvalUser: Boolean(payload.isEvalUser),
  };
}
