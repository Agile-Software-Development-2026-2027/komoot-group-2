import { Component, computed, inject, signal } from '@angular/core';
import { API_BASE_URL } from '../config/api.config';
import { NearbyRoute, PublishedRoute, RoutePublishingService } from '../services/route-publishing.service';
import { normalizeRouteDifficulty } from '../utils/route-difficulty';
import { RouterLink } from '@angular/router';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { LocationService } from '../services/location.service';

export type SortCriteria =
  | 'nearby'
  | 'difficulty-asc'
  | 'difficulty-desc'
  | 'distance-asc'
  | 'distance-desc'
  | 'elevation-asc'
  | 'elevation-desc';

const DIFFICULTY_WEIGHT: Record<string, number> = {
  EASY: 1,
  MEDIUM: 2,
  INTERMEDIATE: 2,
  HARD: 3,
};

@Component({
  selector: 'app-explore-page',
  imports: [CommonModule, FormsModule, RouterLink],
  templateUrl: './explore-page.html',
  styleUrl: './explore-page.css',
})
export class ExplorePage {
  private readonly publishingService = inject(RoutePublishingService);
  private readonly locationService = inject(LocationService);

  protected readonly routes = signal<(NearbyRoute | PublishedRoute)[]>([]);
  protected readonly loading = signal(true);
  protected readonly error = signal<string | null>(null);

  protected readonly searchQuery = signal('');
  protected readonly selectedCategory = signal<string>('ALL');
  protected readonly selectedDifficulty = signal<string>('ALL');

  protected readonly sortBy = signal<SortCriteria>('nearby');

  protected readonly filteredAndSortedRoutes = computed(() => {
    let result = [...this.routes()];

    const query = this.searchQuery().trim().toLowerCase();
    if (query) {
      result = result.filter((r) => r.name.toLowerCase().includes(query));
    }

    const category = this.selectedCategory();
    if (category !== 'ALL') {
      result = result.filter((r) => r.category.toUpperCase() === category.toUpperCase());
    }

    const difficulty = this.selectedDifficulty();
    if (difficulty !== 'ALL') {
      result = result.filter((r) => {
        const d = r.difficulty.toUpperCase();
        if (difficulty === 'MEDIUM') return d === 'MEDIUM' || d === 'INTERMEDIATE';
        return d === difficulty;
      });
    }

    const sort = this.sortBy();
    result.sort((a, b) => {
      switch (sort) {
        case 'nearby': {
          const distA = 'distanceFromUserKm' in a && a.distanceFromUserKm != null ? a.distanceFromUserKm : Infinity;
          const distB = 'distanceFromUserKm' in b && b.distanceFromUserKm != null ? b.distanceFromUserKm : Infinity;
          return distA - distB;
        }
        case 'difficulty-asc': {
          const wA = DIFFICULTY_WEIGHT[a.difficulty.toUpperCase()] ?? 0;
          const wB = DIFFICULTY_WEIGHT[b.difficulty.toUpperCase()] ?? 0;
          return wA - wB;
        }
        case 'difficulty-desc': {
          const wA = DIFFICULTY_WEIGHT[a.difficulty.toUpperCase()] ?? 0;
          const wB = DIFFICULTY_WEIGHT[b.difficulty.toUpperCase()] ?? 0;
          return wB - wA;
        }
        case 'distance-asc': {
          return (a.distanceMeters ?? 0) - (b.distanceMeters ?? 0);
        }
        case 'distance-desc': {
          return (b.distanceMeters ?? 0) - (a.distanceMeters ?? 0);
        }
        case 'elevation-asc': {
          return (a.elevationGain ?? 0) - (b.elevationGain ?? 0);
        }
        case 'elevation-desc': {
          return (b.elevationGain ?? 0) - (a.elevationGain ?? 0);
        }
        default:
          return 0;
      }
    });

    return result;
  });

  protected readonly hasActiveFilters = computed(() => {
    return (
      this.searchQuery().trim() !== '' ||
      this.selectedCategory() !== 'ALL' ||
      this.selectedDifficulty() !== 'ALL'
    );
  });

  async ngOnInit(): Promise<void> {
    await this.loadInitialRoutes();
  }

  protected async loadInitialRoutes(): Promise<void> {
    this.loading.set(true);
    this.error.set(null);

    try {
      const userLoc = await this.locationService.getUserLocation();
      this.publishingService.getNearbyRoutes(userLoc.position).subscribe({
        next: (nearbyList) => {
          if (nearbyList.length > 0) {
            this.routes.set(nearbyList);
            this.loading.set(false);
          } else {
            // Se non ci sono percorsi vicini (entro 100km), carica le rotte pubbliche generali
            this.loadAllPublicRoutes();
          }
        },
        error: () => this.loadAllPublicRoutes(),
      });
    } catch {
      this.loadAllPublicRoutes();
    }
  }

  private loadAllPublicRoutes(): void {
    this.publishingService.getPublicRoutes().subscribe({
      next: (list) => {
        this.routes.set(list);
        this.loading.set(false);
      },
      error: () => {
        this.error.set('Could not load the routes. Try again later.');
        this.loading.set(false);
      },
    });
  }

  protected resetFilters(): void {
    this.searchQuery.set('');
    this.selectedCategory.set('ALL');
    this.selectedDifficulty.set('ALL');
    this.sortBy.set('nearby');
  }

  /** The backend returns a relative picture URL */
  protected pictureSrc(route: PublishedRoute | NearbyRoute): string | null {
    return route.pictureUrl ? `${API_BASE_URL}${route.pictureUrl}` : null;
  }

  protected formatDistance(meters: number | null): string {
    if (meters === null) return '—';
    return meters >= 1000 ? `${(meters / 1000).toFixed(1)} km` : `${Math.round(meters)} m`;
  }

  protected formatTime(minutes: number | null): string {
    if (minutes === null) return '—';
    const h = Math.floor(minutes / 60);
    const m = minutes % 60;
    return h > 0 ? `${h} h ${m} min` : `${m} min`;
  }

  protected formatElevation(gain: number | null | undefined): string {
    if (gain == null) return '—';
    return `+${Math.round(gain)} m`;
  }

  protected formatDistanceFromUser(km: number | null | undefined): string | null {
    if (km == null) return null;
    return `${km.toFixed(1)} km away`;
  }

  protected formatDifficulty(difficulty: string): string {
    return normalizeRouteDifficulty(difficulty);
  }
}