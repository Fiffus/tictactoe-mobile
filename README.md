# TicTacToe Mobile

Mobilní aplikace pro hraní hry **Piškvorky (Tic-Tac-Toe)** mezi dvěma zařízeními prostřednictvím Bluetooth Low Energy (BLE).

Aplikace je vytvořena pomocí frameworků Ionic a Angular a využívá Capacitor pro spuštění na platformě Android.

## Použité technologie

- **Angular 22** – aplikační framework.
- **Ionic 9** – knihovna komponent a uživatelského rozhraní.
- **Capacitor 8** – propojení webové aplikace s nativními funkcemi mobilního zařízení.
- **Bluetooth Low Energy (BLE)** – komunikace mezi zařízeními pomocí pluginu `@capgo/capacitor-bluetooth-low-energy`.
- **TypeScript 6** – hlavní programovací jazyk.
- **Ionicons 8** – sada ikon používaných v aplikaci.
- **ESLint** – kontrola kvality a správnosti kódu.
- **Prettier** – automatické formátování zdrojového kódu.

- **Nix shell** – pro vývoj na NixOS 

## Požadavky

Pro vývoj a spuštění projektu je potřeba mít nainstalované:

- Node.js a npm.
- Ionic CLI.
- Android Studio.
- Android SDK a příslušné nástroje pro sestavení Android aplikací.
- Android zařízení podporující Bluetooth Low Energy.

Doporučená instalace Ionic CLI:

```bash
npm install -g @ionic/cli
```

## Instalace projektu

Nejprve naklonujte repozitář a přejděte do složky projektu:

```bash
git clone https://github.com/Fiffus/tictactoe-mobile.git
cd tictactoe-mobile
```

Nainstalujte potřebné závislosti:

```bash
npm install
```

## Sestavení a spuštění aplikace

### 1. Sestavení aplikace

Sestavte webovou část aplikace:

```bash
ionic build
```

### 2. Synchronizace s Androidem

Proveďte synchronizaci projektu s nativní Android částí pomocí Capacitoru:

```bash
npx cap sync android
```

### 3. Spuštění v Android Studiu

Otevřete pouze složku "Android" v Android Studiu:

V Android Studiu následně:

1. Vyberte připojené Android zařízení.
2. Počkejte na dokončení načtení a sestavení projektu.
3. Klikněte na tlačítko **Run**.

## Další vývojové příkazy

### Kontrola kvality kódu

Kompletní kontrolu projektu lze spustit příkazem:

```bash
npm run lint
```

Kontrola zahrnuje:

- ESLint – kontrola pravidel a kvality kódu.
- TypeScript – kontrola typů v end-to-end testech.
- Prettier – kontrola formátování.

Automatická oprava ESLint a Prettier problémů:

```bash
npm run lint:fix
```

Samostatná kontrola ESLint:

```bash
npm run eslint
```

Samostatná kontrola formátování:

```bash
npm run prettier -- --check
```

Automatické formátování souborů:

```bash
npm run prettier -- --write
```

## Rozdělení práce v týmu

Na vývoji aplikace se podíleli dva členové týmu:

### Tomáš

- Implementace herní logiky.
- Vývoj samotné hry Tic-Tac-Toe.
- Spolupráce Bluetooth komunikace mezi zařízeními.

### Filip

- Implementace navigačních tabů (Tabs).
- Vývoj ostatních aplikačních služeb.
- Spolupráce Bluetooth komunikace mezi zařízeními.

