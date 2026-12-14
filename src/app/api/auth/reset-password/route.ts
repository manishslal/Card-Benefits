/**
 * POST /api/auth/reset-password
 * 
 * Completes password reset with a valid token and new password.
 * 
 * Request body: { token: string, password: string }
 * 
 * Validates:
 * - Token exists and is not expired
 * - Token has not been used already
 * - Password meets security requirements (8+ chars, upper, lower, number)
 * 
 * On success:
 * - Hashes new password with Argon2
 * - Atomically updates the password, clears the reset token, and revokes sessions
 * - Returns redirect URL
 */

import { NextRequest, NextResponse } from 'next/server'
import { readBoundedJson } from '@/features/auth/lib/bounded-json'
import prisma from '@/shared/lib/prisma'
import { validatePassword } from '@/shared/lib/validators/passwordValidator'
import { hashResetToken } from '@/features/auth/lib/reset-token'

interface ResetPasswordRequest {
  token: string
  password: string
}

export async function POST(request: NextRequest): Promise<NextResponse> {
  try {
    const parsed = await readBoundedJson(request)
    if (!parsed.ok) return NextResponse.json({ success: false, message: 'Invalid request' }, { status: parsed.status })
    const body = parsed.value as unknown as ResetPasswordRequest

    // Validate inputs
    if (typeof body.token !== 'string' || !/^[a-f0-9]{64}$/.test(body.token)) {
      return NextResponse.json(
        {
          success: false,
          message: 'Reset token is required',
          field: 'token',
          code: 'INVALID_INPUT'
        },
        { status: 400 }
      )
    }

    if (typeof body.password !== 'string' || !body.password || body.password.length > 256) {
      return NextResponse.json(
        {
          success: false,
          message: 'New password is required',
          field: 'password',
          code: 'INVALID_INPUT'
        },
        { status: 400 }
      )
    }

    // Validate password requirements
    const passwordValidation = validatePassword(body.password)
    if (!passwordValidation.isValid) {
      return NextResponse.json(
        {
          success: false,
          message: 'Password must be at least 8 characters and contain uppercase, lowercase, and numbers',
          field: 'password',
          code: 'INVALID_PASSWORD'
        },
        { status: 400 }
      )
    }

    // Existing plaintext tokens are intentionally invalidated by this change.
    const tokenHash = hashResetToken(body.token)

    // Look up the token digest, never the bearer token itself.
    const user = await prisma.user.findUnique({
      where: { passwordResetToken: tokenHash },
      select: {
        id: true,
        email: true,
        passwordResetExpiry: true
      }
    })

    const grant = user ? null : await prisma.recoveryGrant.findUnique({
      where: { tokenHash }, select: { userId: true }
    })
    const targetUserId = user?.id ?? grant?.userId
    // Token not found
    if (!targetUserId) {
      return NextResponse.json(
        {
          success: false,
          message: 'Invalid or already-used password reset link.',
          code: 'INVALID_TOKEN'
        },
        { status: 400 }
      )
    }

    // Hash new password using argon2
    let hashedPassword: string
    try {
      const { hash } = await import('argon2')
      hashedPassword = await hash(body.password)
    } catch {
      console.error('Password hashing failed')
      return NextResponse.json(
        {
          success: false,
          message: 'Failed to reset password. Please try again later.',
          code: 'INTERNAL_ERROR'
        },
        { status: 500 }
      )
    }

    // Lock before checking the database clock: acquiring the lock can wait long
    // enough for a previously valid token to expire.
    const reset = await prisma.$transaction(async (tx) => {
      const locked = await tx.$queryRaw<{ id: string }[]>`
        SELECT id FROM "User" WHERE id = ${targetUserId} AND "isActive" = true FOR UPDATE
      `
      if (locked.length !== 1) return false
      if (grant) {
        const consumed = await tx.$executeRaw`
          DELETE FROM "RecoveryGrant" WHERE "tokenHash" = ${tokenHash} AND "userId" = ${targetUserId}
            AND "expiresAt" > (clock_timestamp() AT TIME ZONE 'UTC')
        `
        if (consumed !== 1) return false
      }
      const updated = await tx.$executeRaw`
        UPDATE "User"
        SET "passwordHash" = ${hashedPassword}, "passwordResetToken" = NULL,
            "passwordResetExpiry" = NULL, "recoveryInvalidatedAt" = clock_timestamp() AT TIME ZONE 'UTC',
            "updatedAt" = clock_timestamp() AT TIME ZONE 'UTC'
        WHERE id = ${targetUserId} AND "isActive" = true
          AND (${Boolean(grant)} OR ("passwordResetToken" = ${tokenHash} AND "passwordResetExpiry" > clock_timestamp() AT TIME ZONE 'UTC'))
      `
      if (updated !== 1) return false
      await tx.recoveryGrant.deleteMany({ where: { userId: targetUserId } })
      await tx.session.updateMany({
        where: { userId: targetUserId, isValid: true },
        data: { isValid: false },
      })
      return true
    })
    if (!reset) {
      return NextResponse.json(
        { success: false, message: 'Invalid or already-used password reset link.', code: 'INVALID_TOKEN' },
        { status: 400 }
      )
    }

    // Return success with redirect URL
    return NextResponse.json(
      {
        success: true,
        message: 'Password has been reset successfully. Please log in with your new password.',
        redirect: '/login?message=password_reset_success'
      },
      { status: 200 }
    )
  } catch {
    console.error('Password reset failed')
    return NextResponse.json(
      {
        success: false,
        message: 'Failed to reset password. Please try again later.',
        code: 'INTERNAL_ERROR'
      },
      { status: 500 }
    )
  }
}
