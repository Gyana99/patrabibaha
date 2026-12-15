import { HttpClient } from '@angular/common/http';
import { Injectable } from '@angular/core';
import { Observable, catchError, map, of, shareReplay } from 'rxjs';
import { environment } from 'src/environments/environment';

/** Logo published on the admin Logo page, shared by the side nav and the top bar. */
@Injectable({ providedIn: 'root' })
export class LogoService {
  readonly fallbackLogo = 'assets/images/patarabibaha-logo.png';

  readonly logoUrl$: Observable<string> = this.http.get<any>(environment.baseApiURL + 'setting').pipe(
    map((config) => {
      const image = config?.logoList?.image;
      return image ? environment.filePath + 'storage/logo_image/' + image : this.fallbackLogo;
    }),
    catchError(() => of(this.fallbackLogo)),
    shareReplay(1)
  );

  constructor(private http: HttpClient) { }

  /** (error) handler for logo images. */
  useFallback(event: Event): void {
    const img = event.target as HTMLImageElement;
    if (!img.src.endsWith(this.fallbackLogo)) img.src = this.fallbackLogo;
  }
}
