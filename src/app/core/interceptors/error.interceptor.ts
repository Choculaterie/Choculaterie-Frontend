import { HttpInterceptorFn, HttpErrorResponse } from '@angular/common/http';
import { inject } from '@angular/core';
import { Router } from '@angular/router';
import { BehaviorSubject, catchError, filter, switchMap, take, throwError } from 'rxjs';
import { SessionService } from '../services/session.service';
import { ToastService } from '../services/toast.service';
import { AuthService as ApiAuthService } from '../../api/auth';
import { ERRORS } from '../../i18n/labels';

let isRefreshing = false;
const refreshToken$ = new BehaviorSubject<string | null>(null);

export const errorInterceptor: HttpInterceptorFn = (req, next) => {
    const router = inject(Router);
    const session = inject(SessionService);
    const toast = inject(ToastService);
    const authApi = inject(ApiAuthService);

    return next(req).pipe(
        catchError((error) => {

            if (!(error instanceof HttpErrorResponse)) {
                return throwError(() => error);
            }

            const body = error.error;
            if (body && typeof body === 'object' && !(body instanceof Blob) && !body.detail) {
                const text = body.message ?? body.error;
                if (typeof text === 'string') body.detail = text;
            }

            const msg = error.error?.detail ?? error.error?.title ?? error.message;

            switch (error.status) {
                case 401: {

                    if (req.url.includes('/api/Auth/')) {
                        return throwError(() => error);
                    }

                    if (!session.isAuthenticated()) {
                        return throwError(() => error);
                    }

                    const storedRefresh = session.getRefreshToken();
                    if (!storedRefresh) {
                        session.expire();
                        return throwError(() => error);
                    }

                    if (!isRefreshing) {
                        isRefreshing = true;
                        refreshToken$.next(null);

                        return authApi.postApiAuthRefresh({ refreshToken: storedRefresh }).pipe(
                            switchMap((res) => {
                                isRefreshing = false;
                                session.setSession(res, session.isImpersonating());
                                refreshToken$.next(res.token);

                                return next(req.clone({
                                    setHeaders: { Authorization: `Bearer ${res.token}` },
                                }));
                            }),
                            catchError((refreshErr) => {
                                isRefreshing = false;
                                refreshToken$.next(null);
                                if (refreshErr instanceof HttpErrorResponse && refreshErr.status === 401) session.expire();
                                return throwError(() => refreshErr);
                            }),
                        );
                    }

                    return refreshToken$.pipe(
                        filter((token) => token !== null),
                        take(1),
                        switchMap((token) =>
                            next(req.clone({
                                setHeaders: { Authorization: `Bearer ${token}` },
                            })),
                        ),
                    );
                }
                case 403:
                    router.navigate(['/forbidden']);
                    toast.error(ERRORS.noPermission);
                    break;
                case 500:
                case 502:
                case 503:
                    toast.error(msg ?? ERRORS.serverError(error.status));
                    break;
            }

            return throwError(() => error);
        }),
    );
};
