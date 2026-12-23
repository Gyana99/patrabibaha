import { Component, OnDestroy, OnInit } from '@angular/core';
import { Router } from '@angular/router';
import { Subject, Subscription, lastValueFrom } from 'rxjs';
import { debounceTime, distinctUntilChanged } from 'rxjs/operators';
import { AdminAlertService } from 'src/app/services/admin-alert.service';
import { ApiService } from 'src/app/services/api.service';

type Tab = 'members' | 'events';

interface Overview {
  installed: boolean;
  enabled: boolean;
  ready: boolean;
  problems: string[];
  siteId: string | null;
  website: string | null;
  canManage: boolean;
  counts: Record<'pending' | 'sent' | 'failed' | 'refused' | 'conflict' | 'skipped', number>;
  members: { sharing: number; connected: number; waiting: number };
  lastSuccessAt: string | null;
  paused: string | null;
}

/**
 * Settings → Central Synchronization: what this website sends to ChoiceMarriage. Shows the members
 * who agreed to it with both ids, the queue, problems with their reason, and sends again. The API
 * answers for this website only. Data: POST /admin/centralSync/*.
 */
@Component({
  selector: 'app-central-sync',
  templateUrl: './central-sync.component.html',
  styleUrls: ['./central-sync.component.scss'],
})
export class CentralSyncComponent implements OnInit, OnDestroy {
  tab: Tab = 'members';
  readonly tabs: { key: Tab; label: string }[] = [
    { key: 'members', label: 'Members' },
    { key: 'events', label: 'Sync history' },
  ];
  readonly pageSize = 25;

  overview: Overview | null = null;
  rows: any[] = [];
  total = 0;
  page = 1;
  search = '';
  state = '';

  loading = true;
  loadError = '';
  /** Key of the running action, so its button shows it and cannot be pressed twice. */
  busy = '';

  open: number | null = null;
  steps: any[] | null = null;

  private readonly search$ = new Subject<string>();
  private listSub?: Subscription;
  private stepSub?: Subscription;
  private readonly subs = new Subscription();

  constructor(private api: ApiService, private alert: AdminAlertService, private router: Router) {}

  ngOnInit(): void {
    this.subs.add(this.search$.pipe(debounceTime(350), distinctUntilChanged()).subscribe(() => this.reload()));
    this.refresh();
  }

  ngOnDestroy(): void {
    this.subs.unsubscribe();
    this.listSub?.unsubscribe();
    this.stepSub?.unsubscribe();
  }

  refresh(): void {
    this.subs.add(
      this.api.centralSync('overview').subscribe({
        next: (res: any) => {
          if (res?.success) this.overview = res;
        },
        // the list below shows its own error
        error: () => undefined,
      })
    );
    this.load();
  }

  setTab(t: Tab, state = ''): void {
    this.tab = t;
    this.state = state;
    this.search = '';
    this.rows = [];
    this.total = 0;
    this.reload();
  }

  reload(): void {
    this.page = 1;
    this.load();
  }

  onSearch(v: string): void {
    this.search = v;
    this.search$.next(v.trim());
  }

  onPage(p: number): void {
    this.page = p;
    this.load();
  }

  load(): void {
    this.loading = true;
    this.loadError = '';
    this.open = null;
    this.listSub?.unsubscribe();
    const list = { page: this.page, pageSize: this.pageSize };
    const request =
      this.tab === 'members'
        ? this.api.centralSync('members', { ...list, search: this.search.trim(), state: this.state })
        : this.api.centralSync('events', { ...list, memberId: this.search.trim(), status: this.state });
    this.listSub = request.subscribe({
      next: (res: any) => {
        this.loading = false;
        if (!res?.success) {
          this.loadError = this.alert.messageOf(res, 'The data could not be loaded.');
          return;
        }
        this.rows = res.rows || res.items || [];
        this.total = Number(res.total) || 0;
      },
      error: (err) => {
        this.loading = false;
        this.loadError = this.alert.messageOf(err);
      },
    });
  }

  // ------------------------------------------------------------------ actions

  private run(key: string, action: string, body: any, failTitle: string): void {
    if (this.busy) return;
    this.busy = key;
    this.subs.add(
      this.api.centralSync(action, body).subscribe({
        next: (res: any) => {
          this.busy = '';
          if (res?.success) this.alert.toast('success', res.message || 'Done');
          else this.alert.error(failTitle, res);
          this.refresh();
        },
        error: (err) => {
          this.busy = '';
          this.alert.error(failTitle, err);
        },
      })
    );
  }

  test(): void {
    this.run('test', 'test', {}, 'No connection');
  }

  syncMember(r: any): void {
    this.run('m' + r.userId, 'resync', { userId: r.userId }, 'Not sent');
  }

  retry(r: any): void {
    this.run('e' + r.id, 'retry', { id: r.id }, 'Not sent');
  }

  showProblems(r: any): void {
    this.tab = 'events';
    this.state = '';
    this.search = r.userId;
    this.reload();
  }

  async syncAll(): Promise<void> {
    if (this.busy) return;
    const yes = await this.alert.ask({
      title: 'Send all sharing members again?',
      text: 'Every approved member who agreed to appear on ChoiceMarriage is put in the queue. Plans and payments are not sent.',
      confirmText: 'Send all',
    });
    if (!yes) return;
    this.busy = 'all';
    let cursor: string | null = '';
    let queued = 0;
    try {
      while (cursor !== null) {
        const res: any = await lastValueFrom(this.api.centralSync('bulk', { cursor }));
        if (!res?.success) throw res;
        queued += res.queued;
        cursor = res.nextCursor;
      }
      this.alert.toast('success', `${queued} members are waiting to be sent`);
    } catch (err) {
      this.alert.error('Not all members were queued', err);
    }
    this.busy = '';
    this.refresh();
  }

  toggleSteps(r: any): void {
    this.stepSub?.unsubscribe();
    if (this.open === r.id) {
      this.open = null;
      return;
    }
    this.open = r.id;
    this.steps = null;
    this.stepSub = this.api.centralSync('history', { eventId: r.id }).subscribe({
      next: (res: any) => (this.steps = res?.rows || []),
      error: () => (this.steps = []),
    });
  }

  openMember(id: string): void {
    this.router.navigate(['/user', id]);
  }

  // ------------------------------------------------------------------ labels

  get failedCount(): number {
    const c = this.overview?.counts;
    return c ? c.failed + c.refused + c.conflict : 0;
  }

  memberState(s: string): string {
    return ({ synced: 'Synchronized', pending: 'Pending', notsynced: 'Not synchronized', failed: 'Failed', notshared: 'Sharing off' } as Record<string, string>)[s] || s;
  }

  eventState(s: string): string {
    return ({ sent: 'Synchronized', pending: 'Pending', failed: 'Failed', refused: 'Refused', conflict: 'Conflict', skipped: 'Nothing sent' } as Record<string, string>)[s] || s;
  }

  badge(s: string): string {
    return s === 'synced' || s === 'sent' ? 'is-approved' : ['failed', 'refused', 'conflict'].includes(s) ? 'is-rejected' : 'is-pending';
  }

  canRetry(r: any): boolean {
    return ['failed', 'refused', 'conflict'].includes(r.status) || (r.status === 'pending' && r.attempts > 0);
  }

  /** The API sends queue times in UTC without a zone. */
  utc(v: string | null): string | null {
    return v ? v.replace(' ', 'T') + 'Z' : null;
  }

  /** "PHOTO_UPLOAD" → "Photo upload" */
  words(v: string): string {
    const s = v.replace(/_/g, ' ').toLowerCase();
    return s.charAt(0).toUpperCase() + s.slice(1);
  }

  get firstShown(): number {
    return (this.page - 1) * this.pageSize + 1;
  }

  get lastShown(): number {
    return Math.min(this.page * this.pageSize, this.total);
  }
}
