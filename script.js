const canvas = document.getElementById('stadiumCanvas');

let width = 1000, height = 1000;
const centerX = width/2;
const centerY = height/2;

// --- THREE.JS SETUP ---
const scene = new THREE.Scene();
scene.background = new THREE.Color('#050505');

const camera = new THREE.PerspectiveCamera(50, width / height, 1, 5000);
// Tilt camera for a nice isometric/3D view
camera.position.set(centerX, centerY + 800, 800);
camera.lookAt(centerX, centerY, 0);

const renderer = new THREE.WebGLRenderer({ canvas: canvas, antialias: true });
renderer.setSize(width, height);
renderer.shadowMap.enabled = true;

// Controls
const controls = new THREE.OrbitControls(camera, renderer.domElement);
controls.target.set(centerX, centerY, 0);
controls.maxPolarAngle = Math.PI / 2 - 0.05; // Don't go below ground
controls.update();

// Lights
const ambientLight = new THREE.AmbientLight(0xffffff, 0.4);
scene.add(ambientLight);

const dirLight = new THREE.DirectionalLight(0xffffff, 0.8);
dirLight.position.set(centerX - 500, centerY - 500, 1000);
dirLight.castShadow = true;
dirLight.shadow.camera.left = -1000;
dirLight.shadow.camera.right = 1000;
dirLight.shadow.camera.top = 1000;
dirLight.shadow.camera.bottom = -1000;
scene.add(dirLight);

// Common Materials & Geometries
const personGeo = new THREE.CylinderGeometry(2, 2, 8, 8);
personGeo.rotateX(Math.PI / 2); // align to Z axis pointing UP
const matWatching = new THREE.MeshBasicMaterial({ color: 0xff6b35 });
const matEating = new THREE.MeshBasicMaterial({ color: 0x10b981 });
const matMoving = new THREE.MeshBasicMaterial({ color: 0x3b82f6 });
const matHungry = new THREE.MeshBasicMaterial({ color: 0xef4444 });

// Simulation state
let matchLive = true;
let matchMinute = 65; // 2nd half
let animationRunning = true;

// Rates
let entryRate = 8;
let exitRate = 3;
let hungerRate = 5;

// Person class with behaviors
class Person {
    constructor(id, x, y) {
        this.id = id;
        this.x = x;
        this.y = y;
        this.z = 0;
        this.state = 'moving'; // moving, watching, eating
        this.targetX = x;
        this.targetY = y;
        this.speed = 50 + Math.random() * 50; // pixels per second
        this.hunger = Math.random() * 100;
        this.foodShopTarget = null;
        this.seatTarget = null;
        
        // 3D Mesh
        this.mesh = new THREE.Mesh(personGeo, matMoving);
        this.mesh.position.set(this.x, this.y, this.z + 4);
        this.mesh.castShadow = true;
        scene.add(this.mesh);
    }
    
    update(deltaTime) {
        // Update hunger
        if(matchLive && this.state === 'watching') {
            this.hunger += hungerRate * deltaTime * 5;
            if(this.hunger > 80 && Math.random() < 0.1 * deltaTime) {
                this.goToFoodShop();
            }
        }
        
        // Move towards target
        const dx = this.targetX - this.x;
        const dy = this.targetY - this.y;
        const distance = Math.hypot(dx, dy);
        
        if(distance < 5) {
            // Arrived at destination
            if(this.state === 'moving') {
                if(this.foodShopTarget) {
                    this.state = 'eating';
                    this.hunger = Math.max(0, this.hunger - 40);
                    this.foodShopTarget = null;
                    // After eating, return to seat
                    setTimeout(() => {
                        if(this.seatTarget) this.goToSeat();
                    }, 2000);
                } else if(this.seatTarget) {
                    this.state = 'watching';
                }
            }
        } else {
            // Move
            const move = Math.min(this.speed * deltaTime, distance);
            this.x += (dx / distance) * move;
            this.y += (dy / distance) * move;
        }
        
        // Handle Elevation (Z)
        let targetZ = 0;
        if(this.state === 'watching' && this.seatTarget) {
            targetZ = this.seatTarget.tier * 30 + 10;
        } else if(this.state === 'eating') {
            targetZ = 5;
        } else if(this.state === 'exiting' && this.targetGate && this.targetGate.isUnderground) {
            targetZ = -20;
        } else if(this.state === 'moving' && this.entryGate && this.entryGate.isUnderground && Math.hypot(this.x - this.entryGate.x, this.y - this.entryGate.y) < 150) {
            targetZ = -20;
        }
        this.z += (targetZ - this.z) * 0.1; // smooth elevation transition
        
        // Update Mesh
        this.mesh.position.set(this.x, this.y, this.z + 4);
        
        // Update Color
        if(this.state === 'watching') {
            this.mesh.material = (this.hunger > 70) ? matHungry : matWatching;
        } else if (this.state === 'eating') {
            this.mesh.material = matEating;
        } else {
            this.mesh.material = matMoving;
        }
    }
    
    goToFoodShop() {
        if(this.state !== 'watching') return;
        
        let nearestShop = null;
        let nearestDist = Infinity;
        
        for(let shop of foodShops) {
            const dx = shop.x - this.x;
            const dy = shop.y - this.y;
            const dist = Math.hypot(dx, dy);
            if(dist < nearestDist) {
                nearestDist = dist;
                nearestShop = shop;
            }
        }
        
        if(nearestShop) {
            this.state = 'moving';
            this.foodShopTarget = nearestShop;
            this.targetX = nearestShop.x;
            this.targetY = nearestShop.y;
            nearestShop.people.push(this);
        }
    }
    
    goToSeat() {
        if(!this.seatTarget) {
            const emptySeats = seats.filter(s => !s.occupied);
            if(emptySeats.length > 0) {
                const seat = emptySeats[Math.floor(Math.random() * emptySeats.length)];
                this.seatTarget = seat;
                seat.occupied = true;
            }
        }
        
        if(this.seatTarget) {
            this.state = 'moving';
            this.targetX = this.seatTarget.x;
            this.targetY = this.seatTarget.y;
        }
    }
    
    exit() {
        this.state = 'exiting';
        let nearestGate = null;
        let nearestDist = Infinity;
        for(let gate of exitGates) {
            const dx = gate.x - this.x;
            const dy = gate.y - this.y;
            const dist = Math.hypot(dx, dy);
            if(dist < nearestDist) {
                nearestDist = dist;
                nearestGate = gate;
            }
        }
        if(nearestGate) {
            this.targetGate = nearestGate;
            this.targetX = nearestGate.x;
            this.targetY = nearestGate.y;
        }
    }
    
    destroy() {
        scene.remove(this.mesh);
    }
}

// Food shops
let foodShops = [
    { id: 'A', name: "North Food Court", x: centerX, y: centerY - 380, people: [], color: 0x8b5cf6 },
    { id: 'B', name: "East Food Court", x: centerX + 380, y: centerY, people: [], color: 0x8b5cf6 },
    { id: 'C', name: "West Food Court", x: centerX - 380, y: centerY, people: [], color: 0x8b5cf6 }
];

// Gates
let entryGates = [
    { id: 'A', name: "Main Entry", x: centerX, y: centerY + 420, open: true, color: 0xf59e0b, isUnderground: true },
    { id: 'B', name: "VIP Entry", x: centerX - 300, y: centerY + 420, open: true, color: 0xf59e0b, isUnderground: false },
    { id: 'C', name: "East Entry", x: centerX + 420, y: centerY + 200, open: true, color: 0xf59e0b, isUnderground: true },
    { id: 'D', name: "North Entry", x: centerX, y: centerY - 420, open: true, color: 0xf59e0b, isUnderground: false },
    { id: 'E', name: "NE Entry", x: centerX + 300, y: centerY - 420, open: true, color: 0xf59e0b, isUnderground: true },
    { id: 'F', name: "West Entry", x: centerX - 420, y: centerY - 200, open: true, color: 0xf59e0b, isUnderground: false },
    { id: 'G', name: "SE Entry", x: centerX + 300, y: centerY + 420, open: true, color: 0xf59e0b, isUnderground: true }
];

// Add 12 Yellow Gates around the corners (clock face)
for (let i = 0; i < 12; i++) {
    const angle = (i / 12) * Math.PI * 2;
    entryGates.push({
        id: 'Y' + (i+1),
        name: "Yellow Gate " + (i+1),
        x: centerX + Math.cos(angle) * 550,
        y: centerY + Math.sin(angle) * 550,
        open: true,
        color: 0xffff00,
        isUnderground: false
    });
}

let exitGates = [
    { id: '1', name: "North Exit", x: centerX + 200, y: centerY - 430, open: true, color: 0xef4444, isUnderground: true },
    { id: '2', name: "South Exit", x: centerX - 200, y: centerY + 430, open: true, color: 0xef4444, isUnderground: false },
    { id: '3', name: "NW Exit", x: centerX - 200, y: centerY - 430, open: true, color: 0xef4444, isUnderground: true },
    { id: '4', name: "SE Exit", x: centerX + 200, y: centerY + 430, open: true, color: 0xef4444, isUnderground: false },
    { id: '5', name: "West Exit", x: centerX - 420, y: centerY, open: true, color: 0xef4444, isUnderground: true },
    { id: '6', name: "East Exit", x: centerX + 420, y: centerY, open: true, color: 0xef4444, isUnderground: false },
    { id: '7', name: "South Center", x: centerX, y: centerY + 430, open: true, color: 0xef4444, isUnderground: true },
    { id: '8', name: "North Center", x: centerX, y: centerY - 430, open: true, color: 0xef4444, isUnderground: false }
];

// Seats
let seats = [];
let people = [];
let nextPersonId = 0;

// Stadium tiers
const tiers = [
    { name: "LOWER TIER", radiusMin: 100, radiusMax: 250, seatRows: 12, seats: 0 },
    { name: "MIDDLE TIER", radiusMin: 260, radiusMax: 400, seatRows: 14, seats: 0 },
    { name: "UPPER TIER", radiusMin: 410, radiusMax: 530, seatRows: 12, seats: 0 }
];

let seatInstancedMesh;

// Build Static 3D Environment
function build3DStadium() {
    // Pitch
    const pitchGeo = new THREE.CylinderGeometry(85, 85, 2, 32);
    pitchGeo.rotateX(Math.PI / 2);
    const pitchMat = new THREE.MeshLambertMaterial({ color: 0x1a3a2a });
    const pitchMesh = new THREE.Mesh(pitchGeo, pitchMat);
    pitchMesh.position.set(centerX, centerY, 0);
    pitchMesh.receiveShadow = true;
    scene.add(pitchMesh);
    
    // Tiers Geometry
    tiers.forEach((tier, idx) => {
        const ringGeo = new THREE.RingGeometry(tier.radiusMin, tier.radiusMax, 64);
        const ringMat = new THREE.MeshLambertMaterial({ color: 0x0a0a1a, side: THREE.DoubleSide });
        const ringMesh = new THREE.Mesh(ringGeo, ringMat);
        ringMesh.position.set(centerX, centerY, idx * 30 + 5);
        ringMesh.receiveShadow = true;
        scene.add(ringMesh);
        
        // Wall connecting tiers
        if (idx > 0) {
            const wallGeo = new THREE.CylinderGeometry(tier.radiusMin, tier.radiusMin, 30, 64, 1, true);
            wallGeo.rotateX(Math.PI / 2);
            const wallMat = new THREE.MeshLambertMaterial({ color: 0x222222 });
            const wallMesh = new THREE.Mesh(wallGeo, wallMat);
            wallMesh.position.set(centerX, centerY, (idx * 30) - 10);
            scene.add(wallMesh);
        }
    });

    // Shops
    foodShops.forEach(shop => {
        const boxGeo = new THREE.BoxGeometry(40, 30, 20);
        const boxMat = new THREE.MeshLambertMaterial({ color: shop.color, emissive: shop.color, emissiveIntensity: 0.2 });
        const box = new THREE.Mesh(boxGeo, boxMat);
        box.position.set(shop.x, shop.y, 10);
        box.castShadow = true;
        scene.add(box);
    });

    // Entry Gates
    entryGates.forEach(gate => {
        const boxGeo = new THREE.BoxGeometry(30, 16, 15);
        const boxMat = new THREE.MeshLambertMaterial({ color: gate.color, emissive: gate.color, emissiveIntensity: 0.5 });
        const box = new THREE.Mesh(boxGeo, boxMat);
        box.position.set(gate.x, gate.y, gate.isUnderground ? -20 : 7.5);
        scene.add(box);
    });

    // Exit Gates
    exitGates.forEach(gate => {
        const boxGeo = new THREE.BoxGeometry(30, 16, 15);
        const boxMat = new THREE.MeshLambertMaterial({ color: gate.color, emissive: gate.color, emissiveIntensity: 0.5 });
        const box = new THREE.Mesh(boxGeo, boxMat);
        box.position.set(gate.x, gate.y, gate.isUnderground ? -20 : 7.5);
        scene.add(box);
    });
}

// Generate seats
function generateSeats() {
    seats = [];
    tiers.forEach((tier, tierIdx) => {
        const radiusStep = (tier.radiusMax - tier.radiusMin) / tier.seatRows;
        let rowSeats = 0;
        
        for(let row = 0; row < tier.seatRows; row++) {
            const radius = tier.radiusMin + (row + 0.5) * radiusStep;
            const circumference = 2 * Math.PI * radius;
            const seatsPerRow = Math.floor(circumference / 6);
            rowSeats += seatsPerRow;
            
            for(let seatNum = 0; seatNum < seatsPerRow; seatNum++) {
                const angle = (seatNum / seatsPerRow) * Math.PI * 2;
                const x = centerX + Math.cos(angle) * radius;
                const y = centerY + Math.sin(angle) * radius;
                
                seats.push({
                    id: seats.length,
                    x: x, y: y,
                    tier: tierIdx,
                    row: row,
                    seatNum: seatNum,
                    occupied: false,
                    angle: angle,
                    radius: radius
                });
            }
        }
        tier.seats = rowSeats;
    });

    // Instanced Mesh for Seats to maintain high performance in 3D
    const seatGeo = new THREE.BoxGeometry(3, 3, 3);
    const seatMat = new THREE.MeshLambertMaterial({ color: 0x2a2a2a });
    seatInstancedMesh = new THREE.InstancedMesh(seatGeo, seatMat, seats.length);
    scene.add(seatInstancedMesh);

    const dummy = new THREE.Object3D();
    seats.forEach((seat, i) => {
        dummy.position.set(seat.x, seat.y, seat.tier * 30 + 10);
        dummy.updateMatrix();
        seatInstancedMesh.setMatrixAt(i, dummy.matrix);
    });
    seatInstancedMesh.instanceMatrix.needsUpdate = true;
}

// Add new person entering stadium
function addPerson() {
    const gate = entryGates[Math.floor(Math.random() * entryGates.length)];
    if(!gate.open) return;
    
    const person = new Person(nextPersonId++, gate.x, gate.y);
    person.entryGate = gate;
    person.z = gate.isUnderground ? -20 : 0;
    person.goToSeat();
    people.push(person);
}

// Remove person exiting
function removePerson() {
    const watchers = people.filter(p => p.state === 'watching');
    if(watchers.length > 0) {
        const person = watchers[Math.floor(Math.random() * watchers.length)];
        if(person.seatTarget) person.seatTarget.occupied = false;
        person.exit();
        
        // Remove after reaching gate
        setTimeout(() => {
            const index = people.indexOf(person);
            if(index > -1) {
                people[index].destroy();
                people.splice(index, 1);
            }
        }, 3000);
    }
}

// Update simulation
function updateSimulation(deltaTime) {
    // Add/remove people based on rates
    if(Math.random() < entryRate * deltaTime && people.length < 500) {
        addPerson();
    }
    if(Math.random() < exitRate * deltaTime && people.length > 0) {
        removePerson();
    }
    
    // Update each person
    for(let i = 0; i < people.length; i++) {
        people[i].update(deltaTime);
    }
    
    // Update food shop counts
    foodShops.forEach(shop => {
        shop.people = people.filter(p => p.foodShopTarget === shop);
    });
    
    // Update UI
    updateUI();
}

function updateUI() {
    const watching = people.filter(p => p.state === 'watching').length;
    const eating = people.filter(p => p.state === 'eating').length;
    const moving = people.filter(p => p.state === 'moving').length;
    
    document.getElementById('totalPeople').innerText = people.length;
    document.getElementById('watchingMatch').innerText = watching;
    document.getElementById('atFoodShops').innerText = eating;
    document.getElementById('movingCount').innerText = moving;
    
    document.getElementById('shopACount').innerText = foodShops[0].people.length;
    document.getElementById('shopBCount').innerText = foodShops[1].people.length;
    document.getElementById('shopCCount').innerText = foodShops[2].people.length;
    
    // Dynamically update the gate status UI so all new gates fit perfectly
    const gateStatusDiv = document.getElementById('gateStatus');
    if (gateStatusDiv) {
        let gateHtml = '';
        entryGates.forEach(g => {
            gateHtml += `<div>🚪 ENTRY: ${g.name.toUpperCase()}: <span style="color:#10b981">OPEN</span></div>`;
        });
        exitGates.forEach(g => {
            gateHtml += `<div>🚪 EXIT: ${g.name.toUpperCase()}: <span style="color:#10b981">OPEN</span></div>`;
        });
        gateStatusDiv.innerHTML = gateHtml;
    }
}

// Animation loop
let lastFrameTime = performance.now();
function animate(currentTime) {
    const deltaTime = Math.min(0.033, (currentTime - lastFrameTime) / 1000);
    if(deltaTime > 0 && animationRunning) {
        updateSimulation(deltaTime);
        controls.update();
        renderer.render(scene, camera);
    }
    lastFrameTime = currentTime;
    requestAnimationFrame(animate);
}

// Event listeners
document.getElementById('entryRate').addEventListener('input', (e) => {
    entryRate = parseInt(e.target.value);
    document.getElementById('entryVal').innerText = entryRate + " people/sec";
});

document.getElementById('exitRate').addEventListener('input', (e) => {
    exitRate = parseInt(e.target.value);
    document.getElementById('exitVal').innerText = exitRate + " people/sec";
});

document.getElementById('hungerRate').addEventListener('input', (e) => {
    hungerRate = parseInt(e.target.value);
    document.getElementById('hungerVal').innerText = hungerRate + "/10";
});

document.getElementById('matchStartBtn').addEventListener('click', () => {
    matchLive = true;
    document.getElementById('matchStatus').innerHTML = "⚽ MATCH LIVE! (2nd Half)";
    document.getElementById('matchStatus').style.borderLeftColor = "#10b981";
});

document.getElementById('matchEndBtn').addEventListener('click', () => {
    matchLive = false;
    document.getElementById('matchStatus').innerHTML = "⏸️ HALF TIME - Food rush!";
    document.getElementById('matchStatus').style.borderLeftColor = "#f59e0b";
    // During half time, everyone gets hungry
    people.forEach(p => {
        if(p.state === 'watching') {
            p.hunger = 85;
        }
    });
});

document.getElementById('resetBtn').addEventListener('click', () => {
    people.forEach(p => p.destroy());
    people = [];
    seats.forEach(seat => seat.occupied = false);
    nextPersonId = 0;
    entryRate = 8;
    exitRate = 3;
    hungerRate = 5;
    matchLive = true;
    document.getElementById('entryRate').value = 8;
    document.getElementById('exitRate').value = 3;
    document.getElementById('hungerRate').value = 5;
    document.getElementById('entryVal').innerText = "8 people/sec";
    document.getElementById('exitVal').innerText = "3 people/sec";
    document.getElementById('hungerVal').innerText = "5/10";
    document.getElementById('matchStatus').innerHTML = "⚽ MATCH LIVE! (2nd Half)";
});

// Initialize
build3DStadium();
generateSeats();
// Add initial people
for(let i = 0; i < 80; i++) {
    addPerson();
}
animate();
