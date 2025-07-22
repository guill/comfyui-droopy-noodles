// RopePhysics implementation ported from TypeScript

class VerletParticle {
    constructor(x, y, mass = 1) {
        this.x = x;
        this.y = y;
        this.oldX = x;
        this.oldY = y;
        this.pinned = false;
        this.mass = mass;
    }
}

class RopeConstraint {
    constructor(p1, p2, restLength, stiffness = 1) {
        this.p1 = p1;
        this.p2 = p2;
        this.restLength = restLength;
        this.stiffness = stiffness;
    }
}

export class RopePhysics {
    constructor(options = {}) {
        this.segments = options.segments ?? 10;
        this.gravity = options.gravity ?? 0.5;
        this.damping = options.damping ?? 0.99;
        this.stiffness = options.stiffness ?? 0.8;
        this.iterations = options.iterations ?? 3;
        this.mass = options.mass ?? 1;
        this.gradualLengthAdjust = options.gradualLengthAdjust ?? false;
        this.lengthMultiplier = options.lengthMultiplier ?? 1.1;
        this.lengthAdjustSpeed = options.lengthAdjustSpeed ?? 0.05;
        this.stretchThreshold = options.stretchThreshold ?? 1.5;
        this.stretchCorrectionForce = options.stretchCorrectionForce ?? 0.5;
        this.canvasInertiaEnabled = options.canvasInertiaEnabled ?? true;
        this.canvasInertiaForce = options.canvasInertiaForce ?? 0.15;
        this.executionEffect = options.executionEffect ?? 0;
        this.executionEffectStrength = options.executionEffectStrength ?? 1.0;
        this.executionWaveSpeed = options.executionWaveSpeed ?? 1.0;
        
        this.particles = [];
        this.constraints = [];
        this.totalLength = 0;
        this.targetLength = 0;
        this.anchorStart = [0, 0];
        this.anchorEnd = [0, 0];
        this.visualStart = [0, 0]; // Visual connection point (at socket)
        this.visualEnd = [0, 0]; // Visual connection point (at socket)
        this.stretchedSegmentTimers = new Map(); // Track how long each segment has been stretched
        this.isDragging = false; // Flag for dragging ropes - only pin start, not end
        this.executionWavePosition = 0; // For continuous wave effect
        this.executionWaveTime = 0; // Track time for effects
        this.wigglePhase = Math.random() * Math.PI * 2; // Random phase for wiggle
        this.isExecuting = false; // Track if connected to executing node
        this.executionProgress = 0; // Progress of executing node
    }

    initializeRope(start, end, startNodeRect = null, endNodeRect = null) {
        this.particles = [];
        this.constraints = [];
        this.stretchedSegmentTimers.clear();
        
        // Store visual endpoints (at sockets)
        this.visualStart = [start[0], start[1]];
        this.visualEnd = [end[0], end[1]];
        
        // Calculate physics anchors (outside node boundaries)
        const nodeMargin = 7; // Distance outside node to start physics
        
        // For start point: move right if it's an output
        if (startNodeRect) {
            // Assume start is on the right side of the node (output)
            this.anchorStart = [startNodeRect.x + startNodeRect.width + nodeMargin, start[1]];
        } else {
            this.anchorStart = [start[0], start[1]];
        }
        
        // For end point: move left if it's an input
        if (endNodeRect) {
            // Assume end is on the left side of the node (input)
            this.anchorEnd = [endNodeRect.x - nodeMargin, end[1]];
        } else {
            this.anchorEnd = [end[0], end[1]];
        }

        const dx = this.anchorEnd[0] - this.anchorStart[0];
        const dy = this.anchorEnd[1] - this.anchorStart[1];
        const directDistance = Math.sqrt(dx * dx + dy * dy);

        // Total rope length is based on length multiplier
        this.totalLength = directDistance * this.lengthMultiplier;
        this.targetLength = this.totalLength;
        const segmentLength = this.totalLength / this.segments;

        // Create particles along the rope with slight sag
        for (let i = 0; i <= this.segments; i++) {
            const t = i / this.segments;
            const x = this.anchorStart[0] + dx * t;
            // Add initial sag to help form catenary
            const sagAmount = Math.sin(t * Math.PI) * directDistance * 0.05;
            const y = this.anchorStart[1] + dy * t + sagAmount;

            const particle = new VerletParticle(x, y, this.mass);
            particle.oldY = y - sagAmount * 0.1; // Give slight downward velocity
            this.particles.push(particle);
        }

        // Create constraints between adjacent particles with fixed rest length
        for (let i = 0; i < this.particles.length - 1; i++) {
            const p1 = this.particles[i];
            const p2 = this.particles[i + 1];

            this.constraints.push(new RopeConstraint(p1, p2, segmentLength, 1.0));
        }
    }

    updateAnchors(start, end, startNodeRect = null, endNodeRect = null) {
        if (this.particles.length === 0) {
            this.initializeRope(start, end, startNodeRect, endNodeRect);
            return;
        }

        // Update visual endpoints
        this.visualStart = [start[0], start[1]];
        this.visualEnd = [end[0], end[1]];
        
        // Calculate physics anchors (outside node boundaries)
        const nodeMargin = 7;
        
        // For start point: move right if it's an output
        const newAnchorStart = startNodeRect 
            ? [startNodeRect.x + startNodeRect.width + nodeMargin, start[1]]
            : [start[0], start[1]];
        
        // For end point: move left if it's an input
        const newAnchorEnd = endNodeRect
            ? [endNodeRect.x - nodeMargin, end[1]]
            : [end[0], end[1]];

        // Check if distance has changed
        const dx = newAnchorEnd[0] - newAnchorStart[0];
        const dy = newAnchorEnd[1] - newAnchorStart[1];
        const newDistance = Math.sqrt(dx * dx + dy * dy);
        const expectedRopeLength = newDistance * this.lengthMultiplier;

        if (this.gradualLengthAdjust) {
            // Always gradually adjust - never reset
            this.targetLength = expectedRopeLength;
        } else {
            // Original behavior: Re-initialize if the distance has changed significantly
            if (Math.abs(this.totalLength - expectedRopeLength) > newDistance * 0.2) {
                this.initializeRope(start, end, startNodeRect, endNodeRect);
                return;
            }
        }

        // Update anchor positions
        this.anchorStart = newAnchorStart;
        this.anchorEnd = newAnchorEnd;
    }

    step(deltaTime = 1, nodeRectangles, canvasVelocity = [0, 0], executingNode = null) {
        if (this.particles.length === 0) return;
        
        // Update execution state
        this.isExecuting = executingNode !== null;
        this.executionProgress = executingNode?.progress || 0;
        
        // Update wave animation time
        this.executionWaveTime += deltaTime * 0.05 * this.executionWaveSpeed;

        const first = this.particles[0];
        const last = this.particles[this.particles.length - 1];
        if (!last) return;

        // Gradually adjust rope length if enabled
        if (this.gradualLengthAdjust && Math.abs(this.totalLength - this.targetLength) > 0.001) {
            // Smoothly interpolate towards target length
            const lengthDiff = this.targetLength - this.totalLength;
            const adjustment = lengthDiff * this.lengthAdjustSpeed;
            this.totalLength += adjustment;
            
            // Update all constraint rest lengths proportionally
            const segmentLength = this.totalLength / this.segments;
            for (const constraint of this.constraints) {
                constraint.restLength = segmentLength;
            }
        }

        // Verlet integration
        for (let i = 0; i < this.particles.length; i++) {
            const particle = this.particles[i];
            const velX = (particle.x - particle.oldX) * this.damping;
            const velY = (particle.y - particle.oldY) * this.damping;

            particle.oldX = particle.x;
            particle.oldY = particle.y;

            particle.x += velX;
            particle.y += velY + this.gravity * deltaTime * deltaTime * particle.mass;
            
            // Apply canvas inertia force if enabled and canvas is moving
            if (this.canvasInertiaEnabled && this.canvasInertiaForce > 0 && 
                (Math.abs(canvasVelocity[0]) > 0.01 || Math.abs(canvasVelocity[1]) > 0.01)) {
                // Apply force opposite to canvas movement direction
                // Scale by particle mass for consistent feel
                const inertiaScale = this.canvasInertiaForce * particle.mass;
                particle.x -= canvasVelocity[0] * inertiaScale;
                particle.y -= canvasVelocity[1] * inertiaScale;
            }
            
            // Apply gentle pull towards anchor for last particle if dragging
            if (this.isDragging && i === this.particles.length - 1) {
                const pullStrength = 0.02; // Very gentle pull towards mouse (2% per physics frame)
                const dx = this.anchorEnd[0] - particle.x;
                const dy = this.anchorEnd[1] - particle.y;
                particle.x += dx * pullStrength;
                particle.y += dy * pullStrength;
            }
        }

        // Satisfy constraints multiple times for stability
        for (let iter = 0; iter < this.iterations; iter++) {
            // First constrain the endpoints to anchors
            first.x = this.anchorStart[0];
            first.y = this.anchorStart[1];
            
            // Only pin the end if not dragging
            if (!this.isDragging) {
                last.x = this.anchorEnd[0];
                last.y = this.anchorEnd[1];
            }

            // Then satisfy distance constraints
            for (const constraint of this.constraints) {
                const { p1, p2, restLength } = constraint;

                const dx = p2.x - p1.x;
                const dy = p2.y - p1.y;
                const dist = Math.sqrt(dx * dx + dy * dy);

                if (dist > 0) {
                    // Calculate the difference from rest length
                    const diff = (restLength - dist) / dist;
                    const offsetX = dx * diff * 0.5;
                    const offsetY = dy * diff * 0.5;

                    // Apply corrections
                    p1.x -= offsetX;
                    p1.y -= offsetY;
                    p2.x += offsetX;
                    p2.y += offsetY;
                }
            }

            // Apply collisions during constraint solving
            if (nodeRectangles) {
                for (const rect of nodeRectangles) {
                    this.applyRectangleCollision(rect.x, rect.y, rect.width, rect.height);
                }
            }

            // Re-constrain endpoints after distance constraints
            first.x = this.anchorStart[0];
            first.y = this.anchorStart[1];
            last.x = this.anchorEnd[0];
            last.y = this.anchorEnd[1];
        }
        
        // Physics-based execution effects (1-3) are now handled in rendering to ensure visibility
        // Visual effects (4-6) are also handled in rendering
        
        // Apply stretch correction after constraint solving
        this.applyStretchCorrection(nodeRectangles);
    }
    
    applyStretchCorrection(nodeRectangles) {
        if (this.stretchCorrectionForce <= 0 || this.constraints.length === 0) return;
        
        // Calculate average segment length
        let totalCurrentLength = 0;
        const segmentLengths = [];
        
        for (const constraint of this.constraints) {
            const dx = constraint.p2.x - constraint.p1.x;
            const dy = constraint.p2.y - constraint.p1.y;
            const length = Math.sqrt(dx * dx + dy * dy);
            segmentLengths.push(length);
            totalCurrentLength += length;
        }
        
        const averageLength = totalCurrentLength / this.constraints.length;
        const stretchThresholdLength = averageLength * this.stretchThreshold;
        
        // Track which segments are no longer stretched
        const activeStretchedSegments = new Set();
        
        // Find stretched segments and apply corrective forces
        for (let i = 0; i < this.constraints.length; i++) {
            const length = segmentLengths[i];
            
            if (length > stretchThresholdLength) {
                activeStretchedSegments.add(i);
                const constraint = this.constraints[i];
                const p1 = constraint.p1;
                const p2 = constraint.p2;
                
                // Don't apply forces to pinned endpoints
                const p1Index = this.particles.indexOf(p1);
                const p2Index = this.particles.indexOf(p2);
                if (p1Index === 0 || p2Index === this.particles.length - 1) continue;
                
                // Calculate segment direction and perpendicular vectors
                const dx = p2.x - p1.x;
                const dy = p2.y - p1.y;
                
                // Get the two perpendicular directions (normalized)
                const perp1X = -dy / length;
                const perp1Y = dx / length;
                const perp2X = dy / length;
                const perp2Y = -dx / length;
                
                // Convert perpendicular directions to closest cardinal directions
                // For each perpendicular, find which cardinal direction it's closest to
                // Inline the logic to avoid function call overhead
                const absPerp1X = Math.abs(perp1X);
                const absPerp1Y = Math.abs(perp1Y);
                const cardinal1 = absPerp1X > absPerp1Y 
                    ? { x: perp1X > 0 ? 1 : -1, y: 0 }
                    : { x: 0, y: perp1Y > 0 ? 1 : -1 };
                
                const absPerp2X = Math.abs(perp2X);
                const absPerp2Y = Math.abs(perp2Y);
                const cardinal2 = absPerp2X > absPerp2Y
                    ? { x: perp2X > 0 ? 1 : -1, y: 0 }
                    : { x: 0, y: perp2Y > 0 ? 1 : -1 };
                
                // Calculate segment midpoint
                const midX = (p1.x + p2.x) / 2;
                const midY = (p1.y + p2.y) / 2;
                
                // Determine which cardinal direction to use
                let forceX = cardinal1.x;
                let forceY = cardinal1.y;
                let foundPenetratedNode = false;
                
                if (nodeRectangles) {
                    for (const rect of nodeRectangles) {
                        // Check if vertices are on both sides of the rectangle
                        const minX = Math.min(p1.x, p2.x);
                        const maxX = Math.max(p1.x, p2.x);
                        const minY = Math.min(p1.y, p2.y);
                        const maxY = Math.max(p1.y, p2.y);
                        if ((minX < rect.x && maxX > rect.x + rect.width) || (minY < rect.y && maxY > rect.y + rect.height)) {
                            
                            foundPenetratedNode = true;
                            
                            // We're inside this node - find which edge is closest
                            const distToLeft = midX - rect.x;
                            const distToRight = (rect.x + rect.width) - midX;
                            const distToTop = midY - rect.y;
                            const distToBottom = (rect.y + rect.height) - midY;
                            
                            // Find minimum distance to edge
                            const minDist = Math.min(distToLeft, distToRight, distToTop, distToBottom);
                            
                            // Choose the cardinal direction that points toward the closest edge
                            let desiredEscapeX = 0;
                            let desiredEscapeY = 0;
                            
                            if (minDist === distToLeft) {
                                desiredEscapeX = -1; // Escape left
                            } else if (minDist === distToRight) {
                                desiredEscapeX = 1; // Escape right
                            } else if (minDist === distToTop) {
                                desiredEscapeY = -1; // Escape up
                            } else if (minDist === distToBottom) {
                                desiredEscapeY = 1; // Escape down
                            }
                            
                            // Check which cardinal direction matches the desired escape
                            // Since we have two opposite cardinals, one should match
                            if (cardinal1.x === desiredEscapeX && cardinal1.y === desiredEscapeY) {
                                forceX = cardinal1.x;
                                forceY = cardinal1.y;
                            } else if (cardinal2.x === desiredEscapeX && cardinal2.y === desiredEscapeY) {
                                forceX = cardinal2.x;
                                forceY = cardinal2.y;
                            } else {
                                // Neither cardinal directly escapes - this shouldn't happen often
                                // Use the cardinal that has a component in the escape direction
                                if ((desiredEscapeX !== 0 && cardinal1.x === desiredEscapeX) ||
                                    (desiredEscapeY !== 0 && cardinal1.y === desiredEscapeY)) {
                                    forceX = cardinal1.x;
                                    forceY = cardinal1.y;
                                } else {
                                    forceX = cardinal2.x;
                                    forceY = cardinal2.y;
                                }
                            }
                            
                            break; // Found the penetrated node
                        }
                    }
                }
                
                // Track how long this segment has been stretched and penetrating
                let stretchDuration = 0;
                if (foundPenetratedNode) {
                    // Increment timer for this segment
                    stretchDuration = (this.stretchedSegmentTimers.get(i) || 0) + 1;
                    this.stretchedSegmentTimers.set(i, stretchDuration);
                }
                
                // Apply force proportional to how much the segment is stretched
                const stretchRatio = (length - averageLength) / averageLength;
                
                // Escalate force based on how long the segment has been stuck
                // Start at 1x force, increase by 0.5x every 30 frames (~0.5 seconds at 60fps)
                const timeMultiplier = 1.0 + Math.floor(stretchDuration / 1) * 0.5;
                const forceMagnitude = this.stretchCorrectionForce * stretchRatio * Math.min(timeMultiplier, 1000.0); // Cap at 20x
                
                // Apply force to both particles in the chosen cardinal direction
                p1.x += forceX * forceMagnitude;
                p1.y += forceY * forceMagnitude;
                p2.x += forceX * forceMagnitude;
                p2.y += forceY * forceMagnitude;
            }
        }
        
        // Clean up timers for segments that are no longer stretched
        for (const [segmentIndex, _] of this.stretchedSegmentTimers) {
            if (!activeStretchedSegments.has(segmentIndex)) {
                this.stretchedSegmentTimers.delete(segmentIndex);
            }
        }
    }

    getPoints() {
        // Return points including visual endpoints
        const physicsPoints = this.particles.map(p => [p.x, p.y]);
        
        // For dragging ropes, don't append visual end - use the last particle position
        if (this.isDragging) {
            return [this.visualStart, ...physicsPoints];
        }
        
        // For regular ropes, prepend visual start and append visual end to create smooth connection
        return [this.visualStart, ...physicsPoints, this.visualEnd];
    }

    setGravity(gravity) {
        this.gravity = gravity;
    }

    setDamping(damping) {
        this.damping = damping;
    }

    setStiffness(stiffness) {
        this.stiffness = stiffness;
        for (const constraint of this.constraints) {
            constraint.stiffness = stiffness;
        }
    }
    
    // Copy particle positions from another rope, adjusting for different anchor positions
    copyStateFrom(otherRope) {
        if (!otherRope) {
            return false;
        }
        
        // If particle counts don't match, we need to interpolate
        const otherPoints = otherRope.particles.map(p => [p.x, p.y]);
        const otherVelocities = otherRope.particles.map(p => [p.x - p.oldX, p.y - p.oldY]);
        
        // Sample positions along the other rope
        for (let i = 0; i < this.particles.length; i++) {
            const t = i / (this.particles.length - 1); // 0 to 1
            const otherIndex = t * (otherRope.particles.length - 1);
            const lowerIndex = Math.floor(otherIndex);
            const upperIndex = Math.ceil(otherIndex);
            const fraction = otherIndex - lowerIndex;
            
            const myParticle = this.particles[i];
            
            if (lowerIndex === upperIndex) {
                // Exact match
                myParticle.x = otherPoints[lowerIndex][0];
                myParticle.y = otherPoints[lowerIndex][1];
                myParticle.oldX = myParticle.x - otherVelocities[lowerIndex][0];
                myParticle.oldY = myParticle.y - otherVelocities[lowerIndex][1];
            } else {
                // Interpolate between two particles
                myParticle.x = otherPoints[lowerIndex][0] * (1 - fraction) + otherPoints[upperIndex][0] * fraction;
                myParticle.y = otherPoints[lowerIndex][1] * (1 - fraction) + otherPoints[upperIndex][1] * fraction;
                
                const velX = otherVelocities[lowerIndex][0] * (1 - fraction) + otherVelocities[upperIndex][0] * fraction;
                const velY = otherVelocities[lowerIndex][1] * (1 - fraction) + otherVelocities[upperIndex][1] * fraction;
                
                myParticle.oldX = myParticle.x - velX;
                myParticle.oldY = myParticle.y - velY;
            }
        }
        
        // Ensure endpoints match our anchors
        this.particles[0].x = this.anchorStart[0];
        this.particles[0].y = this.anchorStart[1];
        this.particles[this.particles.length - 1].x = this.anchorEnd[0];
        this.particles[this.particles.length - 1].y = this.anchorEnd[1];
        
        return true;
    }

    setMass(mass) {
        this.mass = mass;
        for (const particle of this.particles) {
            particle.mass = mass;
        }
    }
    
    setStretchThreshold(threshold) {
        this.stretchThreshold = threshold;
    }
    
    setStretchCorrectionForce(force) {
        this.stretchCorrectionForce = force;
    }

    applyForce(particleIndex, forceX, forceY) {
        if (particleIndex < 0 || particleIndex >= this.particles.length) return;
        const particle = this.particles[particleIndex];
        if (particle.pinned) return;

        particle.x += forceX;
        particle.y += forceY;
    }

    getNearestParticle(point, maxDistance = Infinity) {
        let minDist = maxDistance;
        let nearestIndex = null;

        for (let i = 0; i < this.particles.length; i++) {
            const particle = this.particles[i];
            const dx = point[0] - particle.x;
            const dy = point[1] - particle.y;
            const dist = Math.sqrt(dx * dx + dy * dy);

            if (dist < minDist) {
                minDist = dist;
                nearestIndex = i;
            }
        }

        return nearestIndex;
    }

    // Apply collision with a rectangle (node boundary)
    applyRectangleCollision(x, y, width, height) {
        const margin = 3; // Small margin to prevent visual overlap
        const nodeTop = y - margin;
        const nodeBottom = y + height + margin;
        const nodeLeft = x - margin;
        const nodeRight = x + width + margin;
        
        // Quick AABB check: if rope bounds don't overlap with rectangle, skip collision checks
        let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
        for (const particle of this.particles) {
            minX = Math.min(minX, particle.x);
            maxX = Math.max(maxX, particle.x);
            minY = Math.min(minY, particle.y);
            maxY = Math.max(maxY, particle.y);
        }
        
        // If rope AABB doesn't overlap with node AABB, skip collision detection
        if (maxX < nodeLeft || minX > nodeRight || maxY < nodeTop || minY > nodeBottom) {
            return;
        }

        for (let i = 1; i < this.particles.length - 1; i++) {
            const particle = this.particles[i];

            // Check if particle is inside the rectangle
            if (particle.x >= nodeLeft && particle.x <= nodeRight &&
                particle.y >= nodeTop && particle.y <= nodeBottom) {
                // Calculate distances to all edges
                const distTop = particle.y - nodeTop;
                const distBottom = nodeBottom - particle.y;
                const distLeft = particle.x - nodeLeft;
                const distRight = nodeRight - particle.x;

                // Find minimum distance to push particle out
                const minDist = Math.min(distTop, distBottom, distLeft, distRight);

                // Push particle to the nearest edge
                if (minDist === distTop) {
                    // Push to top (most common case for ropes)
                    particle.y = nodeTop;
                    // Kill downward velocity completely
                    if (particle.oldY > particle.y) {
                        particle.oldY = particle.y;
                    }
                    // Apply friction to horizontal movement
                    const velX = particle.x - particle.oldX;
                    particle.oldX = particle.x - velX * 0.95;
                } else if (minDist === distBottom) {
                    // Push to bottom
                    particle.y = nodeBottom;
                    if (particle.oldY < particle.y) {
                        particle.oldY = particle.y;
                    }
                } else if (minDist === distLeft) {
                    // Push to left
                    particle.x = nodeLeft;
                    if (particle.oldX > particle.x) {
                        particle.oldX = particle.x;
                    }
                } else {
                    // Push to right
                    particle.x = nodeRight;
                    if (particle.oldX < particle.x) {
                        particle.oldX = particle.x;
                    }
                }
            }
        }
    }
}

// Rope manager for handling multiple ropes
export class RopePhysicsManager {
    constructor(options = {}) {
        this.ropes = new Map();
        this.enabled = true;
        this.globalOptions = options;
        this.collisionEnabled = options.collisionEnabled ?? true;
        this.gradualLengthAdjust = options.gradualLengthAdjust ?? false;
        this.lengthMultiplier = options.lengthMultiplier ?? 1.1;
        this.lengthAdjustSpeed = options.lengthAdjustSpeed ?? 0.05;
    }

    createRope(id, start, end, startNodeRect = null, endNodeRect = null) {
        const rope = new RopePhysics(this.globalOptions);
        rope.initializeRope(start, end, startNodeRect, endNodeRect);
        
        // Mark as dragging rope if ID indicates it
        if (id.startsWith("_dragging_")) {
            rope.isDragging = true;
        }
        
        this.ropes.set(id, rope);
        return rope;
    }

    getRope(id) {
        return this.ropes.get(id);
    }

    updateRope(id, start, end, startNodeRect = null, endNodeRect = null) {
        const rope = this.ropes.get(id);
        if (rope) {
            rope.updateAnchors(start, end, startNodeRect, endNodeRect);
        } else {
            this.createRope(id, start, end, startNodeRect, endNodeRect);
        }
    }

    removeRope(id) {
        this.ropes.delete(id);
    }

    step(deltaTime = 1, nodeRectangles, canvasVelocity = [0, 0], executingNodes = []) {
        if (!this.enabled) return;

        // Pass node rectangles to each rope's step method only if collision is enabled
        const rectangles = this.collisionEnabled ? nodeRectangles : undefined;
        
        // Check which ropes are connected to executing nodes
        const executingNodeIds = new Set(executingNodes.map(n => n.nodeId));
        
        for (const [ropeId, rope] of this.ropes.entries()) {
            // Parse rope ID to get connected node info
            // Rope IDs are in format "linkId" or "linkId_rerouteId"
            const isExecutingRope = this.isRopeConnectedToExecutingNode(ropeId, executingNodeIds);
            
            if (isExecutingRope && executingNodes.length > 0) {
                // Pass execution info for this rope
                rope.step(deltaTime, rectangles, canvasVelocity, executingNodes[0]);
            } else {
                rope.step(deltaTime, rectangles, canvasVelocity, null);
            }
        }
    }
    
    isRopeConnectedToExecutingNode(ropeId, executingNodeIds) {
        // This will be overridden in better.js with actual link->node mapping
        return false;
    }

    clear() {
        this.ropes.clear();
    }

    setEnabled(enabled) {
        this.enabled = enabled;
    }

    isEnabled() {
        return this.enabled;
    }

    setGlobalOptions(options) {
        Object.assign(this.globalOptions, options);
        
        // Update manager properties
        if (options.gradualLengthAdjust !== undefined) this.gradualLengthAdjust = options.gradualLengthAdjust;
        if (options.lengthMultiplier !== undefined) this.lengthMultiplier = options.lengthMultiplier;
        if (options.lengthAdjustSpeed !== undefined) this.lengthAdjustSpeed = options.lengthAdjustSpeed;

        // Apply to existing ropes
        for (const rope of this.ropes.values()) {
            if (options.gravity !== undefined) rope.setGravity(options.gravity);
            if (options.damping !== undefined) rope.setDamping(options.damping);
            if (options.stiffness !== undefined) rope.setStiffness(options.stiffness);
            if (options.mass !== undefined) rope.setMass(options.mass);
            if (options.iterations !== undefined) rope.iterations = options.iterations;
            if (options.gradualLengthAdjust !== undefined) rope.gradualLengthAdjust = options.gradualLengthAdjust;
            if (options.lengthMultiplier !== undefined) rope.lengthMultiplier = options.lengthMultiplier;
            if (options.lengthAdjustSpeed !== undefined) rope.lengthAdjustSpeed = options.lengthAdjustSpeed;
            if (options.stretchThreshold !== undefined) rope.setStretchThreshold(options.stretchThreshold);
            if (options.stretchCorrectionForce !== undefined) rope.setStretchCorrectionForce(options.stretchCorrectionForce);
            if (options.canvasInertiaEnabled !== undefined) rope.canvasInertiaEnabled = options.canvasInertiaEnabled;
            if (options.canvasInertiaForce !== undefined) rope.canvasInertiaForce = options.canvasInertiaForce;
            if (options.executionEffect !== undefined) rope.executionEffect = options.executionEffect;
            if (options.executionEffectStrength !== undefined) rope.executionEffectStrength = options.executionEffectStrength;
            if (options.executionWaveSpeed !== undefined) rope.executionWaveSpeed = options.executionWaveSpeed;
        }
    }

    getRopeIds() {
        return Array.from(this.ropes.keys());
    }

    setCollisionEnabled(enabled) {
        this.collisionEnabled = enabled;
    }

    isCollisionEnabled() {
        return this.collisionEnabled;
    }
}
