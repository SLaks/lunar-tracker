import { LitElement, html, css } from 'lit';
import { customElement, state } from 'lit/decorators.js';
import './home-page';
import './ha-studio-page';

type AppRoute = 'home' | 'home-assistant';

function readRouteFromLocation(): AppRoute {
  if (typeof window === 'undefined') return 'home';
  const hash = window.location.hash.toLowerCase();
  const path = window.location.pathname.toLowerCase();
  if (hash.includes('home-assistant') || path.endsWith('/home-assistant')) {
    return 'home-assistant';
  }
  return 'home';
}

@customElement('lunar-app')
export class LunarApp extends LitElement {
  static styles = css`
    :host {
      display: block;
      min-height: 100vh;
      background: #07090e;
      color: #f1f5f9;
      font-family: 'Plus Jakarta Sans', system-ui, -apple-system, sans-serif;
    }

    .topbar {
      position: sticky;
      top: 0;
      z-index: 40;
      background: rgba(7, 9, 14, 0.9);
      backdrop-filter: blur(10px);
      border-bottom: 1px solid #1e293b;
    }

    .topbar-inner {
      max-width: 1240px;
      margin: 0 auto;
      padding: 0 24px;
      height: 62px;
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 20px;
    }

    .brand {
      display: inline-flex;
      align-items: center;
      gap: 9px;
      text-decoration: none;
      color: #f8fafc;
      font-size: 1rem;
      font-weight: 600;
      letter-spacing: -0.015em;
      white-space: nowrap;
      flex-shrink: 0;
    }

    .brand svg {
      color: #38bdf8;
      flex-shrink: 0;
    }

    .nav-links {
      display: flex;
      align-items: center;
      gap: 24px;
      flex-wrap: nowrap;
    }

    .nav-links a {
      color: #94a3b8;
      text-decoration: none;
      font-size: 0.88rem;
      font-weight: 500;
      white-space: nowrap;
      transition: color 140ms ease;
    }

    .nav-links a:hover,
    .nav-links a.active {
      color: #f8fafc;
    }

    .nav-links a.active {
      color: #38bdf8;
    }

    .nav-cta {
      display: inline-flex;
      align-items: center;
      padding: 7px 14px;
      border-radius: 7px;
      border: 1px solid #38bdf8;
      background: rgba(56, 189, 248, 0.14);
      color: #e0f2fe;
      font-size: 0.84rem;
      font-weight: 600;
      text-decoration: none;
      white-space: nowrap;
      flex-shrink: 0;
      transition: background 140ms ease, color 140ms ease;
    }

    .nav-cta:hover {
      background: #38bdf8;
      color: #07090e;
    }

    @media (max-width: 760px) {
      .nav-links {
        gap: 14px;
      }
      .hide-mobile {
        display: none;
      }
    }
  `;

  @state() private _route: AppRoute = readRouteFromLocation();

  private _onHashChange = (): void => {
    this._route = readRouteFromLocation();
  };

  connectedCallback(): void {
    super.connectedCallback();
    window.addEventListener('hashchange', this._onHashChange);
    window.addEventListener('popstate', this._onHashChange);
  }

  disconnectedCallback(): void {
    super.disconnectedCallback();
    window.removeEventListener('hashchange', this._onHashChange);
    window.removeEventListener('popstate', this._onHashChange);
  }

  private navigate(route: AppRoute, sectionId?: string): void {
    this._route = route;
    const nextHash = route === 'home-assistant' ? '#/home-assistant' : '#/';
    if (window.location.hash !== nextHash) {
      window.location.hash = nextHash;
    }
    if (route === 'home' && sectionId) {
      void this.updateComplete.then(() => {
        const homeEl = this.shadowRoot?.querySelector('lunar-home-page');
        homeEl?.shadowRoot?.querySelector(`#${sectionId}`)?.scrollIntoView({ behavior: 'smooth' });
      });
    } else {
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }
  }

  private handleNavigateEvent(e: CustomEvent<{ route: AppRoute; sectionId?: string }>): void {
    this.navigate(e.detail.route, e.detail.sectionId);
  }

  render() {
    const isHa = this._route === 'home-assistant';
    return html`
      <header class="topbar">
        <div class="topbar-inner">
          <a
            href="#/"
            class="brand"
            @click=${(e: Event) => {
              e.preventDefault();
              this.navigate('home');
            }}
          >
            <svg
              width="20"
              height="20"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              stroke-width="2"
              stroke-linecap="round"
              stroke-linejoin="round"
              aria-hidden="true"
            >
              <path d="M12 3a6 6 0 0 0 9 9 9 9 0 1 1-9-9Z" />
            </svg>
            Lunar Tracker
          </a>

          <nav class="nav-links" aria-label="Primary">
            <a
              href="#/"
              class=${!isHa ? 'active' : ''}
              @click=${(e: Event) => {
                e.preventDefault();
                this.navigate('home', 'demo');
              }}
            >
              Live Demo
            </a>
            <a
              href="#/home-assistant"
              class=${isHa ? 'active' : ''}
              @click=${(e: Event) => {
                e.preventDefault();
                this.navigate('home-assistant');
              }}
            >
              Home Assistant
            </a>
            <a
              href="#/"
              class="hide-mobile"
              @click=${(e: Event) => {
                e.preventDefault();
                this.navigate('home', 'capabilities');
              }}
            >
              Capabilities
            </a>
            <a
              href="#/"
              class="hide-mobile"
              @click=${(e: Event) => {
                e.preventDefault();
                this.navigate('home', 'architecture');
              }}
            >
              Architecture
            </a>
          </nav>

          <a
            href=${isHa ? '#/' : '#/home-assistant'}
            class="nav-cta"
            @click=${(e: Event) => {
              e.preventDefault();
              if (isHa) {
                this.navigate('home', 'demo');
              } else {
                this.navigate('home', 'demo');
              }
            }}
          >
            Try Live Demo
          </a>
        </div>
      </header>

      <main @navigate-route=${this.handleNavigateEvent}>
        ${isHa
          ? html`<lunar-ha-studio-page></lunar-ha-studio-page>`
          : html`<lunar-home-page></lunar-home-page>`}
      </main>
    `;
  }
}

const container = document.getElementById('root');
if (container) {
  container.innerHTML = '<lunar-app></lunar-app>';
}
