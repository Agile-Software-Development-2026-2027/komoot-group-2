import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { provideRouter, Router } from '@angular/router';

import { MenuBar } from './menu-bar';
import { GpxExportService } from '../services/gpx-export.service';
import { AuthService } from '../services/auth.service';
import { SidebarService } from '../services/sidebar.service';
import { ThemeService, DEFAULT_THEME_ID } from '../services/theme.service';
import { AUTH_ENDPOINTS } from '../config/api.config';

/** The File menu has more items ("Add", "Export GPX", ...): find one by its label. */
function findMenuItem(host: HTMLElement, label: string): HTMLButtonElement | undefined {
  return Array.from(host.querySelectorAll<HTMLButtonElement>('.dropdown-item')).find((item) =>
    item.textContent?.includes(label),
  );
}

describe('MenuBar', () => {
  let component: MenuBar;
  let fixture: ComponentFixture<MenuBar>;
  let gpxExportService: GpxExportService;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [MenuBar],
      providers: [provideHttpClient(), provideHttpClientTesting(), provideRouter([])],
    }).compileComponents();

    fixture = TestBed.createComponent(MenuBar);
    component = fixture.componentInstance;
    gpxExportService = TestBed.inject(GpxExportService);
    await fixture.whenStable();
  });

  it('should create', () => {
    expect(component).toBeTruthy();
  });

  it('should open the File dropdown menu when File button is clicked', () => {
    fixture.detectChanges();
    const host = fixture.nativeElement as HTMLElement;

    expect(host.querySelector('.dropdown-menu')).toBeNull();

    const fileBtn = host.querySelector<HTMLButtonElement>('.menu-dropdown-container .menu-btn')!;
    fileBtn.click();
    fixture.detectChanges();

    const dropdown = host.querySelector('.dropdown-menu');
    expect(dropdown).toBeTruthy();

    const exportItem = Array.from(dropdown?.querySelectorAll<HTMLButtonElement>('.dropdown-item') ?? [])
      .find((el) => el.textContent?.includes('Export GPX'));
    expect(exportItem).toBeTruthy();
    expect(exportItem?.textContent).toContain('Export GPX');
  });

  it('should trigger GPX download and close the menu when Export GPX item is clicked', () => {
    const downloadSpy = vi.spyOn(gpxExportService, 'downloadGpx').mockReturnValue('<gpx></gpx>');
    fixture.detectChanges();

    const host = fixture.nativeElement as HTMLElement;
    const fileBtn = host.querySelector<HTMLButtonElement>('.menu-dropdown-container .menu-btn')!;
    fileBtn.click();
    fixture.detectChanges();

    const exportItem = Array.from(host.querySelectorAll<HTMLButtonElement>('.dropdown-item'))
      .find((el) => el.textContent?.includes('Export GPX'))!;
    exportItem.click();
    fixture.detectChanges();

    expect(downloadSpy).toHaveBeenCalledTimes(1);
    expect(component.isFileMenuOpen).toBe(false);
    expect(host.querySelector('.dropdown-menu')).toBeNull();
  });

  it('should close the File dropdown when clicking another menu bar item or navigating', async () => {
    fixture.detectChanges();
    const host = fixture.nativeElement as HTMLElement;
    const fileBtn = host.querySelector<HTMLButtonElement>('.menu-dropdown-container .menu-btn')!;

    // Clicking another item inside the menu bar (e.g. Explore link) closes the dropdown
    fileBtn.click();
    fixture.detectChanges();
    expect(component.isFileMenuOpen).toBe(true);

    const exploreLink = host.querySelector<HTMLAnchorElement>('a[routerLink="/explore"]')!;
    exploreLink.click();
    fixture.detectChanges();

    expect(component.isFileMenuOpen).toBe(false);
    expect(host.querySelector('.dropdown-menu')).toBeNull();

    // Navigating via the router also closes the dropdown
    fileBtn.click();
    fixture.detectChanges();
    expect(component.isFileMenuOpen).toBe(true);

    const router = TestBed.inject(Router);
    router.resetConfig([{ path: 'explore', children: [] }]);
    await router.navigateByUrl('/explore');
    await fixture.whenStable();

    expect(component.isFileMenuOpen).toBe(false);
    expect(host.querySelector('.dropdown-menu')).toBeNull();

    // Dragging/interacting with the map (mousedown/pointerdown even without a click) also closes the dropdown
    fileBtn.click();
    await fixture.whenStable();
    expect(component.isFileMenuOpen).toBe(true);

    document.body.dispatchEvent(new MouseEvent('mousedown', { bubbles: true }));
    await fixture.whenStable();

    expect(component.isFileMenuOpen).toBe(false);
    expect(host.querySelector('.dropdown-menu')).toBeNull();
  });

  describe('authentication', () => {
    let httpMock: HttpTestingController;
    let authService: AuthService;
    let host: HTMLElement;

    const fakeJwt = () => {
      const b64 = (o: object) => btoa(JSON.stringify(o)).replace(/=+$/, '');
      const exp = Math.floor(Date.now() / 1000) + 3600;
      return `${b64({ alg: 'HS256' })}.${b64({ sub: 'mario@example.com', exp })}.sig`;
    };
    const type = (selector: string, value: string) => {
      const input = host.querySelector<HTMLInputElement>(selector)!;
      input.value = value;
      input.dispatchEvent(new Event('input'));
    };
    const click = (selector: string) => host.querySelector<HTMLElement>(selector)!.click();

    beforeEach(() => {
      localStorage.clear();
      httpMock = TestBed.inject(HttpTestingController);
      authService = TestBed.inject(AuthService);
      host = fixture.nativeElement as HTMLElement;
      fixture.detectChanges();
    });

    afterEach(() => {
      httpMock.verify();
      authService.logout();
    });

    it('logs in from the popup and then shows the account popup', async () => {
      click('.user-btn');
      fixture.detectChanges();
      type('#login-email', 'mario@example.com');
      type('#login-password', 'Secret1');
      click('.login-submit-btn');
      fixture.detectChanges();

      const req = httpMock.expectOne(AUTH_ENDPOINTS.login);
      expect(req.request.body).toEqual({ email: 'mario@example.com', password: 'Secret1' });
      req.flush({ token: fakeJwt() });
      await fixture.whenStable();

      expect(host.querySelector('.login-popup')).toBeNull();
      expect(host.querySelector('.user-btn.logged-in')).toBeTruthy();

      click('.user-btn');
      fixture.detectChanges();
      expect(host.querySelector('.account-email')?.textContent).toContain('mario@example.com');

      click('.login-submit-btn'); // "Log out"
      fixture.detectChanges();
      expect(authService.isLoggedIn()).toBe(false);
      expect(host.querySelector('.user-btn.logged-in')).toBeNull();
    });

    it('shows an error when the credentials are wrong', async () => {
      click('.user-btn');
      fixture.detectChanges();
      type('#login-email', 'mario@example.com');
      type('#login-password', 'wrong');
      click('.login-submit-btn');

      httpMock
        .expectOne(AUTH_ENDPOINTS.login)
        .flush(null, { status: 401, statusText: 'Unauthorized' });
      await fixture.whenStable();

      expect(host.querySelector('.auth-error')?.textContent).toContain('Wrong email or password');
      expect(authService.isLoggedIn()).toBe(false);
    });

    it('does not send the registration when the password is too weak', async () => {
      click('.user-btn');
      fixture.detectChanges();
      click('.forgot-password:nth-of-type(2)'); // "Sign up"
      fixture.detectChanges();
      type('#signin-email', 'mario@example.com');
      type('#signin-username', 'mario');
      type('#signin-password', 'weak');
      click('.login-submit-btn');
      await fixture.whenStable();

      httpMock.expectNone(AUTH_ENDPOINTS.register);
      expect(host.querySelector('.auth-error')?.textContent).toContain('criteria');
    });

    function openSignUp(): void {
      click('.user-btn');
      fixture.detectChanges();
      click('.forgot-password:nth-of-type(2)'); // "Sign up"
      fixture.detectChanges();
    }

    it('does not send the registration when the email is missing', async () => {
      openSignUp();
      type('#signin-username', 'mario');
      type('#signin-password', 'Secret123');
      click('.login-submit-btn');
      await fixture.whenStable();

      httpMock.expectNone(AUTH_ENDPOINTS.register);
      expect(host.querySelector('.auth-error')?.textContent).toContain('email');
    });

    it('does not send the login when email or password are empty', async () => {
      click('.user-btn');
      fixture.detectChanges();
      type('#login-email', 'mario@example.com');
      click('.login-submit-btn');
      await fixture.whenStable();

      httpMock.expectNone(AUTH_ENDPOINTS.login);
      expect(host.querySelector('.auth-error')?.textContent).toContain('email and password');
    });

    it('rejects passwords that miss one of the criteria', async () => {
      const weak = ['Short1a', 'alllowercase1', 'ALLUPPERCASE1', 'NoNumbersHere'];
      for (const password of weak) {
        openSignUp();
        type('#signin-email', 'mario@example.com');
        type('#signin-username', 'mario');
        type('#signin-password', password);
        click('.login-submit-btn');
        await fixture.whenStable();

        httpMock.expectNone(AUTH_ENDPOINTS.register);
        expect(host.querySelector('.auth-error')?.textContent).toContain('criteria');
        fixture.componentInstance.closeLoginPopup();
        fixture.detectChanges();
      }
    });

    it('registers a valid user and logs them in automatically', async () => {
      openSignUp();
      type('#signin-email', ' mario@example.com ');
      type('#signin-username', 'mario');
      type('#signin-password', 'Secret123');
      click('.login-submit-btn');
      fixture.detectChanges();

      const req = httpMock.expectOne(AUTH_ENDPOINTS.register);
      expect(req.request.body).toEqual({
        email: 'mario@example.com',
        username: 'mario',
        password: 'Secret123',
      });
      req.flush({ token: fakeJwt() });
      await fixture.whenStable();

      expect(authService.isLoggedIn()).toBe(true);
      expect(host.querySelector('.login-popup')).toBeNull();
    });

    it('shows a message when the email is already registered', async () => {
      openSignUp();
      type('#signin-email', 'mario@example.com');
      type('#signin-username', 'mario');
      type('#signin-password', 'Secret123');
      click('.login-submit-btn');

      httpMock
        .expectOne(AUTH_ENDPOINTS.register)
        .flush(null, { status: 409, statusText: 'Conflict' });
      await fixture.whenStable();

      expect(host.querySelector('.auth-error')?.textContent).toContain('already exists');
      expect(authService.isLoggedIn()).toBe(false);
    });

    it('opens the login popup when a protected call is rejected', async () => {
      authService.requestLogin();
      await fixture.whenStable();

      expect(host.querySelector('#login-title')).toBeTruthy();
    });

    it('keeps the login popup open on pointerdown inside it and closes on pointerdown outside', () => {
      click('.user-btn');
      fixture.detectChanges();

      const emailInput = host.querySelector<HTMLInputElement>('#login-email')!;
      emailInput.dispatchEvent(new Event('pointerdown', { bubbles: true }));
      emailInput.dispatchEvent(new MouseEvent('mousedown', { bubbles: true }));
      fixture.detectChanges();

      expect(host.querySelector('.login-popup')).toBeTruthy();

      document.body.dispatchEvent(new Event('pointerdown', { bubbles: true }));
      fixture.detectChanges();

      expect(host.querySelector('.login-popup')).toBeNull();
    });
  });

  describe('appearance theme selector', () => {
    let themeService: ThemeService;
    let host: HTMLElement;

    beforeEach(() => {
      localStorage.clear();
      themeService = TestBed.inject(ThemeService);
      themeService.reset();
      host = fixture.nativeElement as HTMLElement;
      fixture.detectChanges();
    });

    afterEach(() => {
      themeService.reset();
      localStorage.clear();
    });

    it('opens the appearance popover and lists the interface color palette', () => {
      expect(host.querySelector('.theme-popup')).toBeNull();

      host.querySelector<HTMLButtonElement>('.theme-btn')!.click();
      fixture.detectChanges();

      expect(host.querySelector('.theme-popup')).toBeTruthy();
      expect(host.querySelectorAll('.theme-option').length).toBe(themeService.themes.length);
    });

    it('applies a chosen interface color and resets back to default', () => {
      host.querySelector<HTMLButtonElement>('.theme-btn')!.click();
      fixture.detectChanges();

      const forestBtn = Array.from(host.querySelectorAll<HTMLButtonElement>('.theme-option')).find((btn) =>
        btn.textContent?.includes('Forest'),
      )!;
      forestBtn.click();
      fixture.detectChanges();

      expect(themeService.activeTheme().id).toBe('forest');
      expect(forestBtn.getAttribute('aria-pressed')).toBe('true');

      const resetBtn = host.querySelector<HTMLButtonElement>('.theme-reset-btn')!;
      expect(resetBtn.disabled).toBe(false);
      resetBtn.click();
      fixture.detectChanges();

      expect(themeService.activeTheme().id).toBe(DEFAULT_THEME_ID);
      expect(resetBtn.disabled).toBe(true);
    });

    it('closes the appearance popover on Escape and when opening another menu', () => {
      host.querySelector<HTMLButtonElement>('.theme-btn')!.click();
      fixture.detectChanges();
      expect(host.querySelector('.theme-popup')).toBeTruthy();

      document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
      fixture.detectChanges();
      expect(host.querySelector('.theme-popup')).toBeNull();

      host.querySelector<HTMLButtonElement>('.theme-btn')!.click();
      fixture.detectChanges();
      host.querySelector<HTMLButtonElement>('.user-btn')!.click();
      fixture.detectChanges();

      expect(host.querySelector('.theme-popup')).toBeNull();
      expect(host.querySelector('.login-popup')).toBeTruthy();
    });

    it('lets the user pick and reset global map route and waypoint colors', () => {
      host.querySelector<HTMLButtonElement>('.theme-btn')!.click();
      fixture.detectChanges();

      const routeCrimson = host.querySelector<HTMLButtonElement>('button[aria-label="Route color Crimson"]')!;
      const wpViolet = host.querySelector<HTMLButtonElement>('button[aria-label="Waypoint color Violet"]')!;
      routeCrimson.click();
      wpViolet.click();
      fixture.detectChanges();

      expect(themeService.routeColor()?.id).toBe('crimson');
      expect(themeService.waypointColor()?.id).toBe('violet');
      expect(routeCrimson.getAttribute('aria-pressed')).toBe('true');
      expect(wpViolet.getAttribute('aria-pressed')).toBe('true');

      host.querySelector<HTMLButtonElement>('button[aria-label="Default route colors by category"]')!.click();
      fixture.detectChanges();
      expect(themeService.routeColor()).toBeNull();
      expect(themeService.waypointColor()?.id).toBe('violet');

      host.querySelector<HTMLButtonElement>('.theme-reset-btn')!.click();
      fixture.detectChanges();
      expect(themeService.waypointColor()).toBeNull();
      expect(themeService.isDefault()).toBe(true);
    });

    it('closes the right sidebar when opening the appearance popover', () => {
      const sidebarService = TestBed.inject(SidebarService);
      sidebarService.open();
      expect(sidebarService.isOpen()).toBe(true);

      host.querySelector<HTMLButtonElement>('.theme-btn')!.click();
      fixture.detectChanges();

      expect(host.querySelector('.theme-popup')).toBeTruthy();
      expect(sidebarService.isOpen()).toBe(false);
    });

    it('keeps the appearance popover open on pointerdown inside it and closes on pointerdown outside', () => {
      host.querySelector<HTMLButtonElement>('.theme-btn')!.click();
      fixture.detectChanges();

      const forestBtn = Array.from(host.querySelectorAll<HTMLButtonElement>('.theme-option')).find((btn) =>
        btn.textContent?.includes('Forest'),
      )!;
      forestBtn.dispatchEvent(new Event('pointerdown', { bubbles: true }));
      forestBtn.dispatchEvent(new MouseEvent('mousedown', { bubbles: true }));
      fixture.detectChanges();

      expect(host.querySelector('.theme-popup')).toBeTruthy();

      forestBtn.click();
      fixture.detectChanges();
      expect(themeService.activeTheme().id).toBe('forest');

      document.body.dispatchEvent(new Event('pointerdown', { bubbles: true }));
      fixture.detectChanges();
      expect(host.querySelector('.theme-popup')).toBeNull();
    });
  });
});
