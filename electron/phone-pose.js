import * as THREE from 'three';

// Only override normalized bones for this frame. The animation mixer retains
// its original action, time and weights when the phone disappears.
export function phonePose() {
  let phone, saved=[];
  return (vrm, active) => {
    for (const [node,q] of saved) node.quaternion.copy(q);
    saved=[];
    if (phone) phone.visible=active;
    if (!active) return;
    const bone=name=>vrm.humanoid.getNormalizedBoneNode(name);
    if (!phone) {
      const hand=vrm.humanoid.getRawBoneNode('rightHand');
      if (!hand) return;
      phone=new THREE.Mesh(new THREE.BoxGeometry(.073,.146,.009),new THREE.MeshStandardMaterial({color:0x314156}));
      const screen=new THREE.Mesh(new THREE.PlaneGeometry(.066,.135),new THREE.MeshBasicMaterial({color:0xa2deff,side:THREE.DoubleSide}));
      screen.position.z=.005;
      phone.add(screen);
      hand.add(phone);
      phone.position.set(-.047,.038,0);
      phone.rotation.set(0,Math.PI*.85,-.28);
    }
    for (const [name,x,y,z] of [
      ['rightUpperArm',.15,.46,1.16],['rightLowerArm',0,1.95,0],
      ['rightHand',.15,-.3,.15],['head',.28,-.12,0],['leftUpperArm',0,0,-1.25]
    ]) {
      const node=bone(name);
      if (!node) continue;
      saved.push([node,node.quaternion.clone()]);
      node.rotation.set(x,y,z,'ZXY');
    }
  };
}
