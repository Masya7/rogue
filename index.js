(function(){
  "use strict";

  // Вспомогательные функции
  function randomIntInclusive(min, max) {
    return Math.floor(Math.random() * (max - min + 1)) + min;
  }

  function keyFor(x, y) {
    return x + "," + y;
  }

  const DIRECTIONS = {
    up: { dx: 0, dy: -1 },
    down: { dx: 0, dy: 1 },
    left: { dx: -1, dy: 0 },
    right: { dx: 1, dy: 0 }
  };

  class Game {
    constructor() {
      // Параметры карты
      this.mapWidth = 40;
      this.mapHeight = 24;
      this.tileSize = 25; // px

      // Настройки игрового процесса
      this.roomsMin = 5;
      this.roomsMax = 10;
      this.roomSizeMin = 3;
      this.roomSizeMax = 8;
      this.extraVerticalCorridors = randomIntInclusive(3, 5);
      this.extraHorizontalCorridors = randomIntInclusive(3, 5);

      this.potionsCount = 10;
      this.swordsCount = 2;
      this.enemiesCount = 10;

      this.playerBaseMaxHp = 20;
      this.playerBaseDamage = 3; // усиливается мечами
      this.swordBonus = 2;
      this.potionHeal = 8;

      // Хранилища состояния
      this.grid = []; // 'W' = стена, 'F' = пол
      this.rooms = [];

      this.player = null; // {x,y,hp,maxHp,damage} — герой
      this.enemies = []; // [{id,x,y,hp,maxHp}] — противники
      this.enemiesByPos = new Map(); // ключ "x,y" → объект врага

      this.potions = new Set(); // ключ "x,y"
      this.swords = new Set(); // ключ "x,y"

      // Работа с DOM
      this.fieldElement = document.querySelector('.field');
      if (!this.fieldElement) {
        throw new Error('Element .field not found');
      }

      // Обработка ввода
      this.isGameOver = false;
      this.boundOnKeyDown = this.onKeyDown.bind(this);
    }

    init() {
      // Устанавливаем размеры игрового поля
      this.fieldElement.style.width = (this.mapWidth * this.tileSize) + 'px';
      this.fieldElement.style.height = (this.mapHeight * this.tileSize) + 'px';

      this.generateMap();
      this.placeObjects();
      this.render();

      window.addEventListener('keydown', this.boundOnKeyDown);
    }

    // Генерация карты -------------------------------------------------------
    generateMap() {
      // Заполняем стенами
      this.grid = new Array(this.mapHeight);
      for (let y = 0; y < this.mapHeight; y++) {
        this.grid[y] = new Array(this.mapWidth).fill('W');
      }

      // Размещаем случайные комнаты
      const roomsToCreate = randomIntInclusive(this.roomsMin, this.roomsMax);
      this.rooms = [];
      for (let i = 0; i < roomsToCreate; i++) {
        const width = randomIntInclusive(this.roomSizeMin, this.roomSizeMax);
        const height = randomIntInclusive(this.roomSizeMin, this.roomSizeMax);
        const x = randomIntInclusive(1, Math.max(1, this.mapWidth - width - 2));
        const y = randomIntInclusive(1, Math.max(1, this.mapHeight - height - 2));

        this.carveRoom(x, y, width, height);
        this.rooms.push({ x, y, width, height, cx: Math.floor(x + width / 2), cy: Math.floor(y + height / 2) });
      }

      // Соединяем комнаты последовательно для общей связности
      for (let i = 1; i < this.rooms.length; i++) {
        const prev = this.rooms[i - 1];
        const curr = this.rooms[i];
        if (Math.random() < 0.5) {
          this.carveCorridor(prev.cx, prev.cy, curr.cx, prev.cy);
          this.carveCorridor(curr.cx, prev.cy, curr.cx, curr.cy);
        } else {
          this.carveCorridor(prev.cx, prev.cy, prev.cx, curr.cy);
          this.carveCorridor(prev.cx, curr.cy, curr.cx, curr.cy);
        }
      }

      // Дополнительные длинные вертикальные/горизонтальные коридоры для связности
      for (let v = 0; v < this.extraVerticalCorridors; v++) {
        const x = randomIntInclusive(1, this.mapWidth - 2);
        this.carveCorridor(x, 1, x, this.mapHeight - 2);
      }
      for (let h = 0; h < this.extraHorizontalCorridors; h++) {
        const y = randomIntInclusive(1, this.mapHeight - 2);
        this.carveCorridor(1, y, this.mapWidth - 2, y);
      }

      // Страховка: проверяем связность и соединяем изолированные области с крупнейшей
      this.ensureConnectivity();
    }

    carveRoom(x, y, width, height) {
      for (let yy = y; yy < y + height; yy++) {
        for (let xx = x; xx < x + width; xx++) {
          this.grid[yy][xx] = 'F';
        }
      }
    }

    carveCorridor(x1, y1, x2, y2) {
      const dx = Math.sign(x2 - x1);
      const dy = Math.sign(y2 - y1);

      let x = x1;
      let y = y1;
      this.grid[y][x] = 'F';
      while (x !== x2 || y !== y2) {
        if (x !== x2) x += dx; else if (y !== y2) y += dy;
        this.grid[y][x] = 'F';
      }
    }

    ensureConnectivity() {
      // Группировка клеток пола с помощью обхода в ширину (BFS)
      const visited = new Array(this.mapHeight);
      for (let y = 0; y < this.mapHeight; y++) visited[y] = new Array(this.mapWidth).fill(false);

      const floors = [];
      for (let y = 0; y < this.mapHeight; y++) {
        for (let x = 0; x < this.mapWidth; x++) {
          if (this.grid[y][x] === 'F') floors.push({ x, y });
        }
      }
      if (floors.length === 0) return; // на всякий случай

      const start = floors[0];
      const queue = [start];
      visited[start.y][start.x] = true;
      const reachable = new Set([keyFor(start.x, start.y)]);

      const neighbors = (x, y) => [
        { x: x + 1, y }, { x: x - 1, y }, { x, y: y + 1 }, { x, y: y - 1 }
      ];

      while (queue.length > 0) {
        const { x, y } = queue.shift();
        for (const n of neighbors(x, y)) {
          if (n.x < 0 || n.y < 0 || n.x >= this.mapWidth || n.y >= this.mapHeight) continue;
          if (visited[n.y][n.x]) continue;
          if (this.grid[n.y][n.x] !== 'F') continue;
          visited[n.y][n.x] = true;
          reachable.add(keyFor(n.x, n.y));
          queue.push(n);
        }
      }

      // Для недостижимых областей прокладываем прямой коридор до ближайшей достижимой
      for (const cell of floors) {
        const k = keyFor(cell.x, cell.y);
        if (!reachable.has(k)) {
          // копаем коридор к ближайшей (по манхэттенскому расстоянию) достижимой клетке
          let nearest = null;
          let bestDist = Infinity;
          for (const r of reachable) {
            const [rx, ry] = r.split(',').map(Number);
            const dist = Math.abs(rx - cell.x) + Math.abs(ry - cell.y);
            if (dist < bestDist) {
              bestDist = dist;
              nearest = { x: rx, y: ry };
            }
          }
          if (nearest) {
            this.carveCorridor(cell.x, cell.y, nearest.x, cell.y);
            this.carveCorridor(nearest.x, cell.y, nearest.x, nearest.y);

            // помечаем новые клетки как достижимые (полный пересчёт не обязателен)
          }
        }
      }
    }

    // Размещение объектов и сущностей --------------------------------------
    placeObjects() {
      // Герой
      const playerPos = this.getRandomFreeCell();
      this.player = {
        x: playerPos.x,
        y: playerPos.y,
        hp: this.playerBaseMaxHp,
        maxHp: this.playerBaseMaxHp,
        damage: this.playerBaseDamage
      };

      // Противники
      this.enemies = [];
      this.enemiesByPos.clear();
      for (let i = 0; i < this.enemiesCount; i++) {
        const pos = this.getRandomFreeCell();
        const enemy = {
          id: i + 1,
          x: pos.x,
          y: pos.y,
          hp: 10,
          maxHp: 10,
          damage: 2
        };
        this.enemies.push(enemy);
        this.enemiesByPos.set(keyFor(enemy.x, enemy.y), enemy);
      }

      // Зелья
      this.potions.clear();
      for (let i = 0; i < this.potionsCount; i++) {
        const pos = this.getRandomFreeCell();
        this.potions.add(keyFor(pos.x, pos.y));
      }

      // Мечи
      this.swords.clear();
      for (let i = 0; i < this.swordsCount; i++) {
        const pos = this.getRandomFreeCell();
        this.swords.add(keyFor(pos.x, pos.y));
      }
    }

    getRandomFreeCell() {
      // Любая клетка пола, не занятая героем, врагом или предметом
      const isFree = (x, y) => {
        if (!this.isInBounds(x, y)) return false;
        if (this.grid[y][x] !== 'F') return false;
        if (this.player && this.player.x === x && this.player.y === y) return false;
        if (this.enemiesByPos.has(keyFor(x, y))) return false;
        if (this.potions.has(keyFor(x, y))) return false;
        if (this.swords.has(keyFor(x, y))) return false;
        return true;
      };

      for (let attempt = 0; attempt < 10000; attempt++) {
        const x = randomIntInclusive(1, this.mapWidth - 2);
        const y = randomIntInclusive(1, this.mapHeight - 2);
        if (isFree(x, y)) return { x, y };
      }
      // Резервный путь: последовательный просмотр
      for (let y = 1; y < this.mapHeight - 1; y++) {
        for (let x = 1; x < this.mapWidth - 1; x++) {
          if (isFree(x, y)) return { x, y };
        }
      }
      throw new Error('No free cell available');
    }

    isInBounds(x, y) {
      return x >= 0 && y >= 0 && x < this.mapWidth && y < this.mapHeight;
    }

    isWalkable(x, y) {
      if (!this.isInBounds(x, y)) return false;
      if (this.grid[y][x] !== 'F') return false;
      if (this.enemiesByPos.has(keyFor(x, y))) return false;
      return true;
    }

    // Обработка ввода -------------------------------------------------------
    onKeyDown(e) {
      if (this.isGameOver) return;
      const code = e.code || e.key;
      let acted = false;
      let handled = false;

      if (code === 'KeyW' || code === 'ArrowUp') {
        handled = true;
        acted = this.tryMovePlayer('up');
      } else if (code === 'KeyS' || code === 'ArrowDown') {
        handled = true;
        acted = this.tryMovePlayer('down');
      } else if (code === 'KeyA' || code === 'ArrowLeft') {
        handled = true;
        acted = this.tryMovePlayer('left');
      } else if (code === 'KeyD' || code === 'ArrowRight') {
        handled = true;
        acted = this.tryMovePlayer('right');
      } else if (code === 'Space') {
        handled = true;
        this.playerAttack();
        acted = true;
      }

      if (handled && e.preventDefault) e.preventDefault();

      if (acted) {
        this.enemiesTurn();
        this.render();
        this.checkGameOver();
      }
    }

    tryMovePlayer(dirName) {
      const dir = DIRECTIONS[dirName];
      const nx = this.player.x + dir.dx;
      const ny = this.player.y + dir.dy;
      if (!this.isWalkable(nx, ny)) return false;

      this.player.x = nx;
      this.player.y = ny;

      // Подбираем предметы, если они есть
      const k = keyFor(nx, ny);
      if (this.potions.has(k)) {
        this.potions.delete(k);
        this.player.hp = Math.min(this.player.maxHp, this.player.hp + this.potionHeal);
      }
      if (this.swords.has(k)) {
        this.swords.delete(k);
        this.player.damage += this.swordBonus;
      }
      return true;
    }

    playerAttack() {
      // Атакуем всех врагов на соседних клетках
      const positions = [
        { x: this.player.x + 1, y: this.player.y },
        { x: this.player.x - 1, y: this.player.y },
        { x: this.player.x, y: this.player.y + 1 },
        { x: this.player.x, y: this.player.y - 1 }
      ];
      for (const p of positions) {
        const enemy = this.enemiesByPos.get(keyFor(p.x, p.y));
        if (enemy) {
          enemy.hp -= this.player.damage;
          if (enemy.hp <= 0) {
            this.removeEnemy(enemy);
          }
        }
      }
    }

    enemiesTurn() {
      for (const enemy of [...this.enemies]) { // Создаём копию массива, чтобы безопасно удалять врагов при смерти
        // Если враг рядом с героем — атакует вместо движения
        if (this.isAdjacent(enemy.x, enemy.y, this.player.x, this.player.y)) {
          this.player.hp -= enemy.damage;
          continue;
        }

        // Случайное движение: пытаемся пройти в одной из 4 случайных сторон
        const dirs = ['up', 'down', 'left', 'right'];
        for (let i = dirs.length - 1; i > 0; i--) {
          const j = Math.floor(Math.random() * (i + 1));
          const tmp = dirs[i];
          dirs[i] = dirs[j];
          dirs[j] = tmp;
        }
        for (const d of dirs) {
          const dir = DIRECTIONS[d];
          const nx = enemy.x + dir.dx;
          const ny = enemy.y + dir.dy;
          if (!this.isInBounds(nx, ny)) continue;
          if (this.grid[ny][nx] !== 'F') continue;
          if (this.enemiesByPos.has(keyFor(nx, ny))) continue;
          if (this.player.x === nx && this.player.y === ny) continue; // не заходим на клетку героя

          // Перемещаем врага
          this.enemiesByPos.delete(keyFor(enemy.x, enemy.y));
          enemy.x = nx;
          enemy.y = ny;
          this.enemiesByPos.set(keyFor(enemy.x, enemy.y), enemy);
          break;
        }
      }
    }

    removeEnemy(enemy) {
      const idx = this.enemies.indexOf(enemy);
      if (idx !== -1) this.enemies.splice(idx, 1);
      this.enemiesByPos.delete(keyFor(enemy.x, enemy.y));
    }

    isAdjacent(x1, y1, x2, y2) {
      const dx = Math.abs(x1 - x2);
      const dy = Math.abs(y1 - y2);
      return (dx + dy) === 1;
    }

    checkGameOver() {
      if (this.player.hp <= 0) {
        this.isGameOver = true;
        window.removeEventListener('keydown', this.boundOnKeyDown);
        setTimeout(() => alert('Вы погибли. Игра окончена.'), 10);
      }
      if (this.enemies.length === 0) {
        this.isGameOver = true;
        window.removeEventListener('keydown', this.boundOnKeyDown);
        setTimeout(() => alert('Все противники повержены!'), 10);
      }
    }

    // Отрисовка -------------------------------------------------------------
    render() {
      // Очищаем контейнер поля
      while (this.fieldElement.firstChild) this.fieldElement.removeChild(this.fieldElement.firstChild);

      // Рисуем фон/стены для каждой клетки
      for (let y = 0; y < this.mapHeight; y++) {
        for (let x = 0; x < this.mapWidth; x++) {
          const tile = document.createElement('div');
          tile.className = 'tile' + (this.grid[y][x] === 'W' ? ' tileW' : '');
          tile.style.left = (x * this.tileSize) + 'px';
          tile.style.top = (y * this.tileSize) + 'px';
          tile.style.width = this.tileSize + 'px';
          tile.style.height = this.tileSize + 'px';
          this.fieldElement.appendChild(tile);
        }
      }

      // Предметы: зелья
      for (const key of this.potions) {
        const [x, y] = key.split(',').map(Number);
        const tile = document.createElement('div');
        tile.className = 'tile tileHP';
        tile.style.left = (x * this.tileSize) + 'px';
        tile.style.top = (y * this.tileSize) + 'px';
        tile.style.width = this.tileSize + 'px';
        tile.style.height = this.tileSize + 'px';
        this.fieldElement.appendChild(tile);
      }

      // Предметы: мечи
      for (const key of this.swords) {
        const [x, y] = key.split(',').map(Number);
        const tile = document.createElement('div');
        tile.className = 'tile tileSW';
        tile.style.left = (x * this.tileSize) + 'px';
        tile.style.top = (y * this.tileSize) + 'px';
        tile.style.width = this.tileSize + 'px';
        tile.style.height = this.tileSize + 'px';
        this.fieldElement.appendChild(tile);
      }

      // Враги с полоской здоровья
      for (const enemy of this.enemies) {
        const tile = document.createElement('div');
        tile.className = 'tile tileE';
        tile.style.left = (enemy.x * this.tileSize) + 'px';
        tile.style.top = (enemy.y * this.tileSize) + 'px';
        tile.style.width = this.tileSize + 'px';
        tile.style.height = this.tileSize + 'px';

        const health = document.createElement('div');
        health.className = 'health';
        const perc = Math.max(0, Math.round((enemy.hp / enemy.maxHp) * 100));
        health.style.width = perc + '%';
        tile.appendChild(health);

        this.fieldElement.appendChild(tile);
      }

      // Герой с полоской здоровья
      const pTile = document.createElement('div');
      pTile.className = 'tile tileP';
      pTile.style.left = (this.player.x * this.tileSize) + 'px';
      pTile.style.top = (this.player.y * this.tileSize) + 'px';
      pTile.style.width = this.tileSize + 'px';
      pTile.style.height = this.tileSize + 'px';
      const pHealth = document.createElement('div');
      pHealth.className = 'health';
      pHealth.style.width = Math.max(0, Math.round((this.player.hp / this.player.maxHp) * 100)) + '%';
      pTile.appendChild(pHealth);
      this.fieldElement.appendChild(pTile);
    }
  }

  // Экспорт класса Game в глобальную область видимости
  window.Game = Game;
})(); 